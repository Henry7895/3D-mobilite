"use client";
// Feuille d'accueil sur téléphone : prochains passages autour de soi (ou du centre de la carte).
import { useCallback, useEffect, useState } from "react";
import { api, set, get, useStore, hm } from "@/lib/client/store";
import { MODES, MODE_LABEL, type Mode } from "@/lib/types";
import { Badge } from "./ui";

const SHORT: Partial<Record<Mode, string>> = { transilien: "Train", tram: "Tram", other: "Autres" };
const wait = (t: number) => { const m = Math.round((t - Date.now()) / 60000); return m < 1 ? "à l’approche" : m < 60 ? `${m} min` : hm(t); };

export default function Nearby() {
  const modes = useStore((s) => s.modes), lines = useStore((s) => s.meta?.lines), userPos = useStore((s) => s.userPos), alerts = useStore((s) => s.alerts), bus = useStore((s) => s.bus);
  const hidden = useStore((s) => s.selected !== null || s.stop !== null);
  const [open, setOpen] = useState(false), [stops, setStops] = useState<any[] | null>(null);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 10_000); return () => clearInterval(t); }, []);
  const load = useCallback(async () => {
    const at = get().userPos ?? (await import("./MapView")).mapCenter() ?? get().city?.center;
    if (!at || document.hidden) return;
    const near = await api<any[]>(`/api/stops?near=${at.join(",")}`).catch(() => []);
    setStops(await Promise.all(near.slice(0, 5).map(async (s) => ({ ...s, ...(await api<any>(`/api/stop?id=${s.i}`)) }))));
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 30_000);
    window.addEventListener("idf-move", load);
    return () => { clearInterval(t); window.removeEventListener("idf-move", load); };
  }, [load, userPos, bus]);
  if (hidden || !lines) return null;
  const all = modes.length === MODES.length;
  const shown = (stops ?? []).map((s) => {
    const rows = new Map<string, { line: number; dest: string; times: number[]; status?: string }>();
    for (const d of s.departures) {
      if (!modes.includes(lines[d.line].mode) || d.cancelled || d.time < Date.now() - 30_000) continue;
      const key = d.line + d.dest;
      (rows.get(key) ?? rows.set(key, { line: d.line, dest: d.dest, times: [] }).get(key)!).times.push(d.time);
      const row = rows.get(key)!;
      if (d.src === "rt") row.status ??= d.aimed && d.time - d.aimed >= 60_000 ? `+${Math.round((d.time - d.aimed) / 60000)} min` : "en direct";
    }
    return { ...s, rows: [...rows.values()] };
  }).filter((s) => s.rows.length);
  return (
    <section aria-label="Autour de vous" className="glass sheet pointer-events-auto absolute inset-x-0 bottom-[4.6rem] z-20 flex flex-col md:hidden" style={{ height: open ? "62dvh" : "11.5rem" }}>
      <button className="shrink-0 px-4 pt-2 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="mx-auto mb-2 block h-1 w-10 rounded-full bg-[var(--edge)]" />
        <span className="flex items-baseline justify-between"><b className="text-lg">{userPos ? "Autour de vous" : "Autour de ce point"}</b><span className="text-sm font-semibold text-[var(--accent)]">{open ? "Réduire" : "Tout voir"}</span></span>
      </button>
      <div className="flex shrink-0 gap-2 overflow-x-auto px-4 py-2">
        <button className="chip" aria-pressed={all} onClick={() => set({ modes: [...MODES] })}>Tous</button>
        {MODES.map((m) => <button key={m} className="chip" aria-pressed={!all && modes.includes(m)} onClick={() => set({ modes: [m] })}>{SHORT[m] ?? MODE_LABEL[m]}</button>)}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {!stops && <p className="mute px-1">Recherche des arrêts…</p>}
        {stops && !shown.length && <p className="mute px-1">Aucun passage prévu ici avec ce filtre. Déplacez la carte.</p>}
        {shown.map((s) => (
          <div key={s.i} className="rise mb-2" style={{ animationDelay: `${shown.indexOf(s) * 70}ms` }}>
            <button className="row !py-1 text-sm font-bold" onClick={() => set({ stop: s.i, selected: null })}><span className="flex-1 truncate">{s.name}</span><span className="mute text-xs font-normal">{s.m} m</span></button>
            {s.rows.slice(0, open ? 6 : 2).map((r: any) => (
              <button key={r.line + r.dest} className="row" onClick={() => set({ stop: s.i, selected: null })}>
                <Badge line={r.line} />
                <span className="min-w-0 flex-1 truncate text-sm">{r.dest}{alerts.some((a) => a.severity !== "info" && a.lineIds.includes(lines[r.line].id)) && <small className="block text-orange-500">⚠ Ligne perturbée</small>}{r.status && <small className={`block ${r.status === "en direct" ? "text-emerald-600" : "font-bold text-orange-500"}`}>● {r.status}</small>}</span>
                <span className="text-right leading-tight"><b className="block text-base tabular-nums">{wait(r.times[0])}</b>{r.times[1] && <small className="mute">puis {wait(r.times[1])}</small>}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
