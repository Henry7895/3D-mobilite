// Suivi en direct : notification, carte « écran verrouillé » et pastille sur l'icône.
// Tout repose sur des heures absolues : aucun GPS, uniquement les horaires.
import { api, get, set, hm, PRIM, type Live, type Step } from "./store";

export function view(live: Live, now = Date.now()) {
  const i = live.steps.findIndex((s) => s.at > now - 20_000);
  const done = i < 0, step = live.steps[done ? live.steps.length - 1 : i];
  const min = Math.round((step.at - now) / 60000);
  return {
    done, step, index: done ? live.steps.length - 1 : i,
    wait: done ? "Terminé" : min < 1 ? "à l’approche" : min < 60 ? `${min} min` : hm(step.at), min: Math.max(0, min),
    progress: Math.max(0, Math.min(1, (now - live.start) / (live.end - live.start || 1))),
  };
}

export async function askPermission() {
  if (!("Notification" in window)) return "unsupported";
  return Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
}

let timer: ReturnType<typeof setInterval> | undefined, last = "", lastStep = -1;
const TAG = "idf-live";

export const liveAlert = (live: Live) => get().alerts.find((a) => a.severity !== "info" && a.lineIds.some((l) => live.lines.includes(l)));

/** Cale les heures sur le temps réel de l'arrêt suivant, seulement si la course est identifiée sans ambiguïté. */
let asked = 0;
async function sync(live: Live) {
  if (!PRIM || Date.now() - asked < 30_000) return live;
  asked = Date.now();
  const v = view(live), step = v.step;
  if (v.done || step.stop === undefined || !step.aimed) return live;
  const d = (await api<any>(`/api/stop?id=${step.stop}`).catch(() => null))?.departures.find((x: any) => x.src === "rt" && x.line === step.line && x.aimed && Math.abs(x.aimed - step.aimed!) < 90_000);
  if (!d || get().live !== live) return get().live ?? live;
  const shift = d.time - step.at, late = Math.round((d.time - d.aimed) / 60000);
  const next: Live = { ...live, end: live.end + shift, status: d.cancelled ? "SUPPRIMÉ" : late > 0 ? `retard ${late} min` : "à l’heure",
    steps: live.steps.map((s, n) => (n < v.index ? s : { ...s, at: s.at + shift })) };
  set({ live: next });
  return next;
}

async function push(current: Live) {
  const live = await sync(current);
  if (get().live !== live) return;
  const v = view(live);
  const title = `${live.badge.name} · ${v.done ? "Arrivée" : v.wait}`;
  const after = live.steps[v.index + 1];
  const body = `${v.step.title} ${v.step.place} (${hm(v.step.at)})${after && !v.done ? `\nPuis : ${after.place} à ${hm(after.at)}` : ""}\n${live.heading} · fin ${hm(live.end)} · ${live.status ?? "horaires prévus"}${liveAlert(live) ? `\\n⚠ ${liveAlert(live)!.title}` : ""}`;
  lockScreen(live, v);
  try { if (v.done) await (navigator as any).clearAppBadge?.(); else await (navigator as any).setAppBadge?.(v.min); } catch { /* non pris en charge */ }
  if (title + body !== last && "Notification" in window && Notification.permission === "granted") {
    last = title + body;
    const reg = await navigator.serviceWorker?.getRegistration();
    const icon = new URL("icon-192.png", reg?.scope ?? location.href).href;
    // sonne à chaque nouvelle étape, se met à jour en silence entre deux
    const fresh = v.index !== lastStep; lastStep = v.index;
    await reg?.showNotification(title, { body, tag: TAG, icon, badge: icon, silent: !fresh, renotify: fresh, requireInteraction: true } as NotificationOptions);
  }
  if (v.done) { clearInterval(timer); setTimeout(() => get().live === live && stopLive(), 60_000); }
}

export async function startLive(live: Live) {
  const granted = askPermission(); // à appeler tout de suite, pendant l'appui
  stopLive();
  set({ live });
  await granted;
  last = ""; lastStep = -1; asked = 0;
  await push(live);
  timer = setInterval(() => { const l = get().live; if (l) push(l); }, 10_000);
}

export function stopLive() {
  clearInterval(timer);
  set({ live: null });
  lockOff();
  (navigator as any).clearAppBadge?.()?.catch?.(() => {});
  navigator.serviceWorker?.getRegistration().then(async (r) => (await r?.getNotifications({ tag: TAG }))?.forEach((n) => n.close()));
}

export async function followVehicle(id: string) {
  const permission = askPermission();
  const t = await api<{ line: number; dest: string; stops: { i: number; name: string; time: number }[]; index: number }>(`/api/track?id=${id}`).catch(() => null);
  await permission;
  const line = t && get().meta?.lines[t.index];
  if (!t || !line) return;
  await startLive({
    kind: "vehicle", id, start: t.stops[0].time, end: t.stops[t.stops.length - 1].time,
    badge: { name: line.name, color: line.color, text: line.text }, heading: `→ ${t.dest}`,
    steps: t.stops.map((s) => ({ at: s.time, title: "Prochain arrêt :", place: s.name, stop: s.i, line: t.index, aimed: s.time })), highlight: null, lines: [line.id],
  });
}

export function followTrip(it: any) {
  const lines = get().meta!.lines, steps: Step[] = [];
  for (const l of it.legs) {
    if (l.type === "walk") steps.push({ at: l.end, title: "Marchez jusqu’à", place: l.to });
    else {
      const name = lines[l.line]?.name ?? "";
      steps.push({ at: l.start, title: `Montez dans ${name} direction ${l.dest} à`, place: l.from, stop: l.fromStop, line: l.line, aimed: l.start });
      (l.stops ?? []).slice(1).forEach((s: string, n: number, all: string[]) =>
        steps.push({ at: l.times?.[n + 1] ?? l.end, title: n === all.length - 1 ? "Descendez à" : `${all.length - n - 1} arrêt(s) avant de descendre :`, place: s }));
    }
  }
  const first = it.legs.find((l: any) => l.type === "ride");
  const badge = first ? lines[first.line] : { name: "À pied", color: "#64748b", text: "#ffffff" };
  const drawn = it.legs.filter((l: any) => l.geometry.length > 1);
  return startLive({
    kind: "trip", id: `trip:${it.departure}`, start: it.departure, end: it.arrival,
    badge: { name: badge.name, color: badge.color, text: badge.text }, heading: `Arrivée ${hm(it.arrival)}`, steps,
    lines: it.legs.filter((l: any) => l.type === "ride").map((l: any) => lines[l.line]?.id),
    highlight: { shapes: drawn.map((l: any) => l.geometry), color: drawn.map((l: any) => (l.type === "walk" ? "#64748b" : lines[l.line]?.color)), stops: drawn.map((l: any) => l.geometry[0]) },
  });
}

/* ---- Écran verrouillé : carte « lecteur multimédia » alimentée par une piste muette ---- */
let audio: HTMLAudioElement | null = null;
function silence() {
  const rate = 8000, n = rate * 30, b = new DataView(new ArrayBuffer(44 + n));
  const text = (at: number, s: string) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF"); b.setUint32(4, 36 + n, true); text(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, rate, true); b.setUint32(28, rate, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true); text(36, "data"); b.setUint32(40, n, true);
  for (let i = 0; i < n; i++) b.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([b], { type: "audio/wav" }));
}
export async function lockOn() {
  audio ??= Object.assign(new Audio(silence()), { loop: true });
  try {
    await audio.play();
    set({ lockCard: true });
    navigator.mediaSession?.setActionHandler("stop", stopLive);
    navigator.mediaSession?.setActionHandler("pause", lockOff);
    const l = get().live; if (l) lockScreen(l, view(l));
  } catch { set({ lockCard: false }); }
}
export function lockOff() {
  audio?.pause();
  if (navigator.mediaSession) navigator.mediaSession.metadata = null;
  set({ lockCard: false });
}
let art = "";
function lockScreen(live: Live, v: ReturnType<typeof view>) {
  if (!get().lockCard || !("mediaSession" in navigator)) return;
  const key = v.wait + v.step.place;
  if (key === art && navigator.mediaSession.metadata) return;
  art = key;
  const c = document.createElement("canvas"); c.width = c.height = 512;
  const g = c.getContext("2d")!;
  const txt = (s: string, y: number, size: number, color: string) => { g.fillStyle = color; g.font = `800 ${size}px system-ui, sans-serif`; g.fillText(s, 256, y, 460); };
  g.fillStyle = "#0b0f19"; g.fillRect(0, 0, 512, 512); g.textAlign = "center";
  g.fillStyle = live.badge.color; g.beginPath(); g.roundRect(96, 40, 320, 110, 55); g.fill();
  txt(live.badge.name, 118, 68, live.badge.text);
  txt(v.wait, 270, 92, "#ffffff"); txt(v.step.place, 350, 44, "#ffffff"); txt(live.heading, 410, 34, "#94a3b8");
  g.fillStyle = "#334155"; g.fillRect(40, 450, 432, 14); g.fillStyle = live.badge.color; g.fillRect(40, 450, 432 * v.progress, 14);
  navigator.mediaSession.metadata = new MediaMetadata({ title: `${live.badge.name} · ${v.wait}`, artist: `${v.step.title} ${v.step.place}`, album: live.heading, artwork: [{ src: c.toDataURL("image/png"), sizes: "512x512", type: "image/png" }] });
  navigator.mediaSession.playbackState = "playing";
}
