import { route, BadRequest } from "@/lib/server/api";
export const GET = route("commune", async (_s, q) => {
  const code = q.get("code") ?? "";
  if (!/^\d{5}$/.test(code)) throw new BadRequest("Code commune invalide");
  const res = await fetch(`https://geo.api.gouv.fr/communes/${code}?format=geojson&geometry=contour`, { signal: AbortSignal.timeout(6000) });
  return res.ok ? res.json() : null;
});
