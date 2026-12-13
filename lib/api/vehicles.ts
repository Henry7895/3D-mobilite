import { route, nums } from "@/lib/server/api";
import { snapshot, stats } from "@/lib/server/vehicles";
import { along } from "@/lib/geo";
const LIMIT = 7000;
export const GET = route("vehicles", async (s, q) => {
  const bbox = q.get("bbox") ? nums(q.get("bbox"), 4) : null;
  const modes = new Set((q.get("modes") ?? "").split(",").filter(Boolean));
  const snap = await snapshot(s);
  let list = snap.all.filter((v) => {
    if (modes.size && !modes.has(s.lines[v.line].mode)) return false;
    if (!bbox) return true;
    const [lon, lat] = along(s.patterns[v.pattern].shape, s.cum[v.pattern], v.k[1]).p;
    return lon >= bbox[0] && lat >= bbox[1] && lon <= bbox[2] && lat <= bbox[3];
  });
  const matching = list.length;
  if (list.length > LIMIT) { // on garde d'abord le réseau ferré
    list = [...list].sort((a, b) => Number(s.lines[a.line].mode === "bus") - Number(s.lines[b.line].mode === "bus")).slice(0, LIMIT);
  }
  return {
    generatedAt: snap.at, vehicles: list.map((v) => ({ ...v, nextName: s.stops[v.next].name })),
    truncated: matching - list.length, stats: stats(s, snap.all), realtime: snap.rt,
  };
});
