// Recherche par nom, par proximité ou par emprise
import { route, nums, BadRequest } from "@/lib/server/api";
import { linesAt, nearbyStops, type Store } from "@/lib/server/store";
import { meters } from "@/lib/geo";
const norm = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[-’']/g, " ");
let index: { s: Store; list: { i: number; n: string }[] } | null = null;
const view = (s: Store, i: number) => ({ i, name: s.stops[i].name, lon: s.stops[i].lon, lat: s.stops[i].lat, lines: linesAt(s, i) });

export const GET = route("stops", (s, q) => {
  if (q.get("near")) {
    const [lon, lat] = nums(q.get("near"), 2);
    const out = new Map<number, ReturnType<typeof view> & { m: number }>();
    for (const x of nearbyStops(s, lon, lat, 1200)) {
      const i = s.stationOf(x.stop);
      if (!out.has(i)) out.set(i, { ...view(s, i), m: Math.round(x.m) });
      if (out.size >= 12) break;
    }
    return [...out.values()];
  }
  if (q.get("bbox")) {
    const [w, so, e, n] = nums(q.get("bbox"), 4);
    if (e - w > 0.1 || n - so > 0.1) throw new BadRequest("Zone trop grande");
    return s.stops.flatMap((st, i) => (!st.station && st.lon >= w && st.lon <= e && st.lat >= so && st.lat <= n ? [{ i: s.stationOf(i), name: st.name, lon: st.lon, lat: st.lat }] : [])).slice(0, 1500);
  }
  const term = norm(q.get("q") ?? "").trim();
  if (term.length < 2 || term.length > 80) return [];
  if (index?.s !== s) {
    const ids = new Set(s.stops.flatMap((st, i) => (st.station ? [] : [s.stationOf(i)])));
    index = { s, list: [...ids].map((i) => ({ i, n: norm(s.stops[i].name) })) };
  }
  const hits = index.list.filter((x) => x.n.includes(term)).sort((a, b) => Number(!a.n.startsWith(term)) - Number(!b.n.startsWith(term)) || a.n.length - b.n.length);
  const out: ReturnType<typeof view>[] = [];
  for (const h of hits.slice(0, 200)) { // fusionne les quais homonymes voisins
    const v = view(s, h.i);
    const twin = out.find((o) => o.name === v.name && meters([o.lon, o.lat], [v.lon, v.lat]) < 250);
    if (twin) twin.lines = [...new Set([...twin.lines, ...v.lines])];
    else out.push(v);
    if (out.length >= 12) break;
  }
  return out;
});
