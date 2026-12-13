import { route, int } from "@/lib/server/api";
export const GET = route("line", (s, q) => {
  const l = int(q.get("id"), s.lines.length);
  const patterns = [...s.linePatterns[l]].sort((a, b) => s.patternTrips[b].length - s.patternTrips[a].length).slice(0, 12);
  const stations = new Map<number, { i: number; name: string; lon: number; lat: number }>();
  for (const p of patterns) for (const st of s.patterns[p].stops) {
    const i = s.stationOf(st);
    stations.set(i, { i, name: s.stops[i].name, lon: s.stops[i].lon, lat: s.stops[i].lat });
  }
  return { shapes: patterns.map((p) => s.patterns[p].shape), heads: [...new Set(patterns.map((p) => s.patterns[p].head))], stations: [...stations.values()] };
});
