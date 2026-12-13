import { MODES, type Network, type Mode } from "../types";
import { cumulate, meters } from "../geo";

export interface Store extends Network {
  dur: Int32Array;                 // durée de chaque course
  typical: number[][];             // profil horaire représentatif de chaque parcours
  buckets: number[][];             // courses actives par heure de service
  patternTrips: number[][];        // courses par parcours, triées par départ
  linePatterns: number[][];
  stopPatterns: number[][];
  cum: number[][];                 // distance cumulée de chaque tracé
  grid: Map<string, number[]>;
  children: Map<number, number[]>;
  stationOf: (stop: number) => number;
  lineById: Map<string, number>;
  stopByCode: Map<string, number>;
}
export const CELL = 0.005;
export const cellKey = (lon: number, lat: number) => `${Math.floor(lon / CELL)},${Math.floor(lat / CELL)}`;

export function buildStore(n: Network): Store {
  const count = n.trips.length / 4;
  const dur = new Int32Array(count);
  const typical: number[][] = [], buckets: number[][] = [], patternTrips: number[][] = n.patterns.map(() => []);
  for (let i = 0; i < count; i++) {
    const [p, , start, f] = [n.trips[i * 4], n.trips[i * 4 + 1], n.trips[i * 4 + 2], n.trips[i * 4 + 3]];
    const prof = n.profiles[f];
    dur[i] = prof[prof.length - 1];
    typical[p] ??= prof;
    patternTrips[p].push(i);
    for (let h = Math.floor(start / 3600); h <= Math.floor((start + dur[i]) / 3600); h++) (buckets[h] ??= []).push(i);
  }
  for (const list of patternTrips) list.sort((a, b) => n.trips[a * 4 + 2] - n.trips[b * 4 + 2]);
  const linePatterns: number[][] = n.lines.map(() => []);
  const stopPatterns: number[][] = n.stops.map(() => []);
  n.patterns.forEach((p, i) => { linePatterns[p.line].push(i); for (const s of new Set(p.stops)) stopPatterns[s].push(i); });
  const grid = new Map<string, number[]>(), children = new Map<number, number[]>(), stopByCode = new Map<string, number>();
  n.stops.forEach((s, i) => {
    const code = s.id.match(/(\d+)$/)?.[1];
    const key = `${s.station ? "SP" : "Q"}:${code}`;
    if (code && (/^IDFM:\d+$/.test(s.id) || !stopByCode.has(key))) stopByCode.set(key, i); // les quais simples sont prioritaires
    if (s.station) return;
    const k = cellKey(s.lon, s.lat);
    (grid.get(k) ?? grid.set(k, []).get(k)!).push(i);
    if (s.parent >= 0) (children.get(s.parent) ?? children.set(s.parent, []).get(s.parent)!).push(i);
  });
  return {
    ...n, dur, typical, buckets, patternTrips, linePatterns, stopPatterns, grid, children, stopByCode,
    cum: n.patterns.map((p) => cumulate(p.shape)),
    stationOf: (i) => (n.stops[i].parent >= 0 ? n.stops[i].parent : i),
    lineById: new Map(n.lines.map((l, i) => [l.id, i])),
  };
}

export function nearbyStops(s: Store, lon: number, lat: number, radius: number) {
  const out: { stop: number; m: number }[] = [];
  const rx = Math.ceil(radius / 350), ry = Math.ceil(radius / 500);
  const cx = Math.floor(lon / CELL), cy = Math.floor(lat / CELL);
  for (let x = cx - rx; x <= cx + rx; x++) for (let y = cy - ry; y <= cy + ry; y++)
    for (const i of s.grid.get(`${x},${y}`) ?? []) {
      const m = meters([lon, lat], [s.stops[i].lon, s.stops[i].lat]);
      if (m <= radius) out.push({ stop: i, m });
    }
  return out.sort((a, b) => a.m - b.m);
}
export const stationModes = (s: Store, station: number): Mode[] => {
  const set = new Set(linesAt(s, station).map((l) => s.lines[l].mode));
  return MODES.filter((m) => set.has(m));
};
export function linesAt(s: Store, station: number) {
  const ids = [station, ...(s.children.get(station) ?? [])];
  return [...new Set(ids.flatMap((i) => s.stopPatterns[i].map((p) => s.patterns[p].line)))];
}
