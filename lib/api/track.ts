// Horaire complet d'une course suivie : heures absolues, utilisables même sans nouvelle requête.
import { route, BadRequest } from "@/lib/server/api";
import { serviceDays } from "@/lib/server/schedule";

export const GET = route("track", (s, q) => {
  const [kind, index, tag] = (q.get("id") ?? "").split(":");
  const t = Number(index), day = serviceDays(Date.now()).find((d) => d.tag === tag);
  if (kind !== "th" || !day || !Number.isInteger(t) || t < 0 || t >= s.trips.length / 4) throw new BadRequest("Course inconnue");
  const pat = s.patterns[s.trips[t * 4]], off = s.profiles[s.trips[t * 4 + 3]], start = Date.now() - (day.sec - s.trips[t * 4 + 2]) * 1000;
  return { index: pat.line,
    line: pat.line, dest: pat.head, stops: pat.stops.map((i, n) => ({ i, name: s.stops[i].name, time: Math.round(start + off[n] * 1000) })) };
});
