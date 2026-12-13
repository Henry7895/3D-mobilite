import { route, BadRequest, int } from "@/lib/server/api";
export const GET = route("patterns", (s, q) => {
  const ids = (q.get("ids") ?? "").split(",");
  if (ids.length > 300) throw new BadRequest("Trop de parcours demandés");
  return Object.fromEntries(ids.map((v) => { const i = int(v, s.patterns.length); return [i, s.patterns[i].shape]; }));
});
