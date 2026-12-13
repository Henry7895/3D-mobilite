import { route, int } from "@/lib/server/api";
export const GET = route("pattern", (s, q) => {
  const p = s.patterns[int(q.get("id"), s.patterns.length)];
  return { line: p.line, head: p.head, shape: p.shape, stops: p.stops.map((i, k) => ({ i: s.stationOf(i), stop: i, name: s.stops[i].name, lon: s.stops[i].lon, lat: s.stops[i].lat, d: p.dist[k] })) };
});
