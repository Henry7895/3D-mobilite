"use client";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { api, get, set, useStore, hm, age, toggleFavLine, toggleFavStop } from "@/lib/client/store";
import { along, cumulate, type LL } from "@/lib/geo";
import { MODE_LABEL } from "@/lib/types";
import { Badge } from "./ui";
import { flyTo } from "./MapView";
import { followVehicle, stopLive } from "@/lib/client/live";

function Drawer({ title, onClose, peek, children }: { title: React.ReactNode; onClose: () => void; peek?: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <motion.aside initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} aria-live="polite"
      className="glass pointer-events-auto absolute z-30 flex flex-col rounded-2xl inset-x-2 bottom-[4.75rem] max-h-[65dvh] max-md:!bg-[var(--bg)] md:inset-x-auto md:right-3 md:top-[4.5rem] md:bottom-auto md:max-h-[calc(100dvh-10rem)] md:w-[22rem]">
      <header className="flex items-center gap-2 p-4 pb-2"><div className="flex-1 font-semibold">{title}</div><button className="chip" onClick={onClose} aria-label="Fermer">✕</button></header>
      {peek && <div className="px-4 pb-2">{peek}<button className="chip mt-2 md:!hidden" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Réduire ▾" : "Détails ▴"}</button></div>}
      <div className={`overflow-y-auto px-4 pb-4 text-sm ${peek && !open ? "max-md:hidden" : ""}`}>{children}</div>
    </motion.aside>
  );
}
const Info = ({ k, v }: { k: string; v: React.ReactNode }) => (<div className="flex justify-between gap-3 border-b border-[var(--edge)] py-1.5"><dt className="mute">{k}</dt><dd className="text-right">{v}</dd></div>);

export function VehicleDetails() {
  const id = useStore((s) => s.selected);
  const v = useStore((s) => s.vehicles.find((x) => x.id === s.selected) ?? null);
  const line = useStore((s) => (v ? s.meta?.lines[v.line] : undefined));
  const demo = useStore((s) => s.meta?.demo);
  const alerts = useStore((s) => s.alerts);
  const follow = useStore((s) => s.live?.id === s.selected);
  const fav = useStore((s) => !!line && s.favLines.includes(line.id));
  const [pattern, setPattern] = useState<any>(null);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 2000); return () => clearInterval(t); }, []);
  useEffect(() => {
    setPattern(null);
    if (v?.pattern === undefined || !line) return;
    let off = false;
    api<any>(`/api/pattern?id=${v.pattern}`).then((p) => {
      if (off) return;
      setPattern(p);
      set({ highlight: { shapes: [p.shape], color: [line.color], stops: p.stops.map((s: any) => [s.lon, s.lat] as LL) } });
    }).catch(() => {});
    return () => { off = true; set({ highlight: null }); };
  }, [v?.pattern, id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!id) return null;
  const close = () => set({ selected: null, follow: false });
  if (!v || !line) return <Drawer title="Véhicule" onClose={close}><p className="mute">Ce véhicule n’est plus dans la zone suivie (course terminée ou hors de l’écran).</p></Drawer>;

  // position courante estimée le long du tracé
  const t = (Date.now() + get().skew - v.at) / 1000, k = v.k;
  let i = 0; while (i + 3 < k.length && k[i + 2] <= t) i += 2;
  const d = i + 3 < k.length ? k[i + 1] + Math.max(0, Math.min(1, (t - k[i]) / (k[i + 2] - k[i] || 1))) * (k[i + 3] - k[i + 1]) : k[i + 1];
  const pos = pattern ? along(pattern.shape, cumulate(pattern.shape), d).p : null;
  const ahead = pattern?.stops.filter((s: any) => s.d > d) ?? [];
  const mine = alerts.filter((a) => a.lineIds.includes(line.id));
  // heure prévue à chaque arrêt, d'après la trajectoire reçue
  const when = (dist: number) => { for (let n = 0; n < k.length; n += 2) if (n > 0 && Math.abs(k[n + 1] - dist) < 1) return v.at + k[n] * 1000 - get().skew; return null; };
  const behind = pattern?.stops.filter((s: any) => s.d <= d).slice(-1) ?? [];
  const strip = [...behind, ...ahead.slice(0, 3)];
  const timeline = strip.length > 1 && (
    <ol className="timeline" style={{ ["--c" as string]: line.color }}>
      {strip.map((s: any, n: number) => <li key={n} className={n === behind.length ? "now" : ""}><i /><span>{s.name}</span><b>{n >= behind.length && when(s.d) ? hm(when(s.d)!) : ""}</b></li>)}
    </ol>
  );
  const state = v.delay === null ? (v.src === "th" ? "Prévu à l’horaire" : "En circulation") : v.delay > 90 ? `Retard d’environ ${Math.round(v.delay / 60)} min` : v.delay < -90 ? `En avance d’environ ${Math.round(-v.delay / 60)} min` : "À l’heure";

  return (
    <Drawer onClose={close} peek={<><p className="text-sm">Prochain arrêt : <b>{ahead[0]?.name ?? v.nextName}</b></p>{timeline}</>} title={<span className="flex items-center gap-2"><Badge line={v.line} /> {MODE_LABEL[line.mode]} → {v.dest}</span>}>
      <p className="mb-2 rounded-lg border border-amber-400/40 bg-amber-400/10 p-2 text-xs">
        {demo ? "DÉMONSTRATION : véhicule fictif." : v.src === "rt" ? "Position ESTIMÉE d’après les prochains passages temps réel. Ce n’est pas un point GPS." : "Position THÉORIQUE calculée d’après les horaires programmés."}
      </p>
      <dl>
        <Info k="Ligne" v={line.name} />
        <Info k="Destination" v={v.dest} />
        <Info k="Opérateur" v={line.operator} />
        <Info k="Identifiant" v={v.src === "rt" ? v.id.split(":").slice(2).join(":") : "Non disponible (course théorique)"} />
        <Info k="Position" v={pos ? `${pos[1].toFixed(5)}, ${pos[0].toFixed(5)} (estimée)` : "…"} />
        <Info k="Vitesse" v="Non communiquée" />
        <Info k="Prochain arrêt" v={ahead[0]?.name ?? v.nextName} />
        <Info k="État" v={state} />
        <Info k={v.src === "rt" ? "Données reçues à" : "Calculé à"} v={age(v.updated)} />
      </dl>
      <div className="my-3 flex flex-wrap gap-2">
        <button className="chip" aria-pressed={follow} onClick={() => { if (follow) { stopLive(); set({ follow: false }); } else { set({ follow: true }); if (pos) flyTo(pos, 16); followVehicle(v.id); } }}>{follow ? "Arrêter le suivi" : "🔔 Suivre"}</button>
        <button className="chip" aria-pressed={fav} onClick={() => toggleFavLine(line.id)}>{fav ? "★ Favori" : "☆ Ligne favorite"}</button>
      </div>
      {mine.length > 0 && <div className="mb-3"><h3 className="font-semibold">Alertes sur la ligne</h3>{mine.slice(0, 4).map((a) => <p key={a.id} className="mt-1 text-xs">⚠ {a.title}</p>)}</div>}
      <h3 className="font-semibold">Prochains arrêts</h3>
      <ol>{ahead.map((s: any, n: number) => <li key={n}><button className="row" onClick={() => { flyTo([s.lon, s.lat]); set({ stop: s.i, selected: null }); }}><span className="h-2 w-2 rounded-full" style={{ background: line.color }} />{s.name}</button></li>)}</ol>
    </Drawer>
  );
}

const wait = (t?: number) => { if (!t) return "Supprimé"; const m = Math.round((t - Date.now()) / 60000); return m < 1 ? "à l’approche" : m < 60 ? `${m} min` : hm(t); };
/** Regroupe les passages par ligne et destination */
function board(list: any[]) {
  const groups = new Map<string, { line: number; dest: string; times: number[]; status?: string }>();
  for (const d of list) {
    if (d.time < Date.now() - 30_000) continue;
    const key = d.line + "|" + d.dest;
    (groups.get(key) ?? groups.set(key, { line: d.line, dest: d.dest, times: [] }).get(key)!).times.push(d.cancelled ? 0 : d.time);
    const g = groups.get(key)!;
    if (d.src === "rt") g.status ??= d.cancelled ? "Un passage supprimé" : d.aimed && d.time - d.aimed >= 60_000 ? `Retard ${Math.round((d.time - d.aimed) / 60000)} min` : "Temps réel : à l’heure";
  }
  for (const g of groups.values()) g.times = g.times.filter(Boolean);
  return [...groups.values()].filter((g) => g.times.length || g.status);
}

export function StopDetails() {
  const id = useStore((s) => s.stop);
  const alerts = useStore((s) => s.alerts);
  const lines = useStore((s) => s.meta?.lines);
  const demo = useStore((s) => s.meta?.demo);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 10_000); return () => clearInterval(t); }, []);
  const fav = useStore((s) => s.favStops.some((x) => x.i === s.stop));
  useEffect(() => {
    setData(null); setError("");
    if (id === null) return;
    let off = false;
    const load = () => api<any>(`/api/stop?id=${id}`).then((r) => !off && setData(r)).catch((e) => !off && setError(e.message));
    load(); const t = setInterval(load, 45_000);
    return () => { off = true; clearInterval(t); };
  }, [id]);
  if (id === null || !lines) return null;
  const ids = new Set(data?.lines.map((l: number) => lines[l].id));
  const mine = alerts.filter((a) => a.lineIds.some((l) => ids.has(l)));
  return (
    <Drawer title={data?.name ?? "Arrêt"} onClose={() => set({ stop: null })}>
      {error && <p role="alert">{error}</p>}
      {!data ? !error && <p className="mute">Chargement…</p> : <>
        <div className="flex flex-wrap gap-1">{data.lines.map((l: number) => <Badge key={l} line={l} />)}</div>
        <div className="my-2 flex flex-wrap gap-2">
          <button className="chip" onClick={() => flyTo([data.lon, data.lat], 16.5)}>Centrer</button>
          <button className="chip" aria-pressed={fav} onClick={() => toggleFavStop(data.i, data.name)}>{fav ? "★ Favori" : "☆ Favori"}</button>
          <button className="chip" onClick={() => set({ station: { name: data.name, lines: data.lines }, stop: null })}>Filtrer la carte</button>
        </div>
        <h3 className="mt-3 font-semibold">Prochains passages</h3>
        {data.departures.length === 0 && <p className="mute">Aucun passage trouvé dans les 90 prochaines minutes.</p>}
        {board(data.departures).map((g, n) => (
          <div key={n} className={n === 0 ? "hero" : "row !cursor-default"} style={n === 0 ? { background: lines[g.line].color, color: lines[g.line].text } : undefined}>
            {n > 0 && <Badge line={g.line} />}
            <span className="min-w-0 flex-1">
              {n === 0 && <small className="block truncate uppercase">{lines[g.line].name} → {g.dest}</small>}
              {n === 0 ? <b className="text-2xl leading-tight">{wait(g.times[0])}</b> : <span className="block truncate">{g.dest}</span>}
              {g.status && <small className="block font-bold">● {g.status}</small>}
            </span>
            <span className="text-right">
              {n > 0 && <b className="block tabular-nums">{wait(g.times[0])}</b>}
              {g.times.length > 1 && <small className={n ? "mute" : ""}>puis {g.times.slice(1, 3).map((t) => wait(t)).join(", ")}</small>}
            </span>
          </div>
        ))}
        <p className="mute text-xs">{demo ? "Démonstration fictive" : data.departures.some((d: any) => d.src === "rt") ? "Les passages marqués ● sont en temps réel, les autres sont prévus" : "Horaires prévus : les retards ne sont pas inclus"}</p>
        {data.realtimeError && <p className="mute text-xs">Temps réel : {data.realtimeError}</p>}
        {data.transfers.length > 0 && <><h3 className="mt-3 font-semibold">Correspondances à moins de 250 m</h3><div className="flex flex-wrap gap-1">{data.transfers.map((l: number) => <Badge key={l} line={l} />)}</div></>}
        <h3 className="mt-3 font-semibold">Perturbations</h3>
        {mine.length === 0 ? <p className="mute">{alerts.length || demo ? "Aucune alerte connue sur ces lignes." : "Information trafic non disponible ou aucune alerte."}</p> : mine.slice(0, 6).map((a) => <p key={a.id} className="mt-1">⚠ {a.title}</p>)}
      </>}
    </Drawer>
  );
}
