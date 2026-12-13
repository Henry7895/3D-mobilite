import { get, type LiveVehicle } from "./store";
import { inRing, type LL } from "../geo";

export function troubledLines() {
  const { alerts, meta } = get();
  const ids = new Set(alerts.filter((a) => a.severity !== "info").flatMap((a) => a.lineIds));
  return new Set((meta?.lines ?? []).flatMap((l, i) => (ids.has(l.id) ? [i] : [])));
}
/** Prédicat commun à la carte, aux listes et aux compteurs « visibles » */
export function makeFilter() {
  const s = get(), lines = s.meta?.lines ?? [];
  const modes = new Set(s.modes), only = new Set(s.lineFilter), station = s.station && new Set(s.station.lines);
  const troubled = s.troubledOnly ? troubledLines() : null;
  const dest = s.destination.trim().toLowerCase();
  return (v: LiveVehicle) => {
    const l = lines[v.line];
    return !!l && modes.has(l.mode) && (!only.size || only.has(v.line)) && (!s.operator || l.operator === s.operator) &&
      (!dest || v.dest.toLowerCase().includes(dest)) && (!station || station.has(v.line)) && (!troubled || troubled.has(v.line));
  };
}
export const inZone = (p: LL) => { const z = get().zone; return !z || z.ring.some((r) => inRing(p, r)); };
