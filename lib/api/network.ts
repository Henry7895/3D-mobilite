// Tracés du réseau ferré et gares, pour le fond « transport »
import { route } from "@/lib/server/api";
import { stationModes, type Store } from "@/lib/server/store";
let memo: { s: Store; body: unknown } | null = null;
export const GET = route("network", (s) => {
  if (memo?.s === s) return memo.body;
  const features: unknown[] = [], stations = new Set<number>();
  s.lines.forEach((l, li) => {
    if (l.mode === "bus") return;
    const seen = new Set<number>();
    for (const p of [...s.linePatterns[li]].sort((a, b) => s.patterns[b].stops.length - s.patterns[a].stops.length)) {
      const ids = s.patterns[p].stops.map(s.stationOf);
      if (ids.every((i) => seen.has(i))) continue; // parcours déjà couvert
      ids.forEach((i) => { seen.add(i); stations.add(i); });
      features.push({ type: "Feature", properties: { line: li, lineId: l.id, mode: l.mode, color: l.color, name: l.name }, geometry: { type: "LineString", coordinates: s.patterns[p].shape } });
    }
  });
  const body = {
    lines: { type: "FeatureCollection", features },
    stations: { type: "FeatureCollection", features: [...stations].map((i) => ({ type: "Feature", properties: { i, name: s.stops[i].name, modes: stationModes(s, i).join(",") }, geometry: { type: "Point", coordinates: [s.stops[i].lon, s.stops[i].lat] } })) },
  };
  memo = { s, body };
  return body;
});
