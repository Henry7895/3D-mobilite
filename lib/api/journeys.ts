import { route, nums, BadRequest } from "@/lib/server/api";
import { plan, choose, fallback, walkOnly } from "@/lib/server/router";
import { navitiaPlan } from "@/lib/server/navitia";
import { getAlerts } from "@/lib/server/traffic";
export const GET = route("journeys", async (s, q) => {
  const [a0, a1] = nums(q.get("from"), 2), [b0, b1] = nums(q.get("to"), 2);
  
  const when = q.get("when") ? Number(q.get("when")) : Date.now();
  if (!Number.isFinite(when) || Math.abs(when - Date.now()) > 45 * 86_400_000) throw new BadRequest("Date invalide");
  const arriveBy = q.get("arrive") === "1";
  let source = "Calculateur Île-de-France Mobilités (PRIM)";
  const live = s.meta.demo ? null : await navitiaPlan(s, [a0, a1], [b0, b1], when, arriveBy);
  let itineraries = live ? choose(live) : null;
  if (!itineraries) {
    source = s.meta.demo ? "DÉMONSTRATION — réseau fictif" : "Calcul local sur horaires théoriques (sans temps réel)";
    itineraries = plan(s, [a0, a1], [b0, b1], when, arriveBy);
  }
  let note = "";
  if (!itineraries.length && !arriveBy) ({ list: itineraries, note } = fallback(s, [a0, a1], [b0, b1], when));
  const walk = walkOnly([a0, a1], [b0, b1], when);
  if (walk && !arriveBy && (!itineraries.length || walk.arrival <= itineraries[0].arrival)) itineraries = [walk, ...itineraries];
  const { alerts } = await getAlerts(s);
  return {
    source, note,
    itineraries: itineraries.map((it) => {
      const ids = new Set(it.legs.flatMap((l) => (l.line !== undefined ? [s.lines[l.line].id] : [])));
      return { ...it, alerts: alerts.filter((x) => x.severity !== "info" && x.lineIds.some((l) => ids.has(l))).slice(0, 4).map((x) => x.title) };
    }),
  };
});
