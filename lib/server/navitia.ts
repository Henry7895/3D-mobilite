import { prim } from "./prim";
import type { Store } from "./store";
import type { Itinerary, Leg } from "./router";
import type { LL } from "../geo";

const toEpoch = (v: string) => {
  const local = Date.parse(v.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)$/, "$1-$2-$3T$4:$5:$6Z"));
  const paris = new Date(local).toLocaleString("sv-SE", { timeZone: "Europe/Paris" }).replace(" ", "T") + "Z";
  return local - (Date.parse(paris) - local);
};

export async function navitiaPlan(s: Store, a: LL, b: LL, when: number, arriveBy: boolean): Promise<Itinerary[] | null> {
  const dt = new Date(when).toLocaleString("sv-SE", { timeZone: "Europe/Paris" }).replace(/[-:]/g, "").replace(" ", "T");
  const q = new URLSearchParams({ from: `${a[0]};${a[1]}`, to: `${b[0]};${b[1]}`, datetime: dt, datetime_represents: arriveBy ? "arrival" : "departure", min_nb_journeys: "4" });
  const r = await prim<any>(`/v2/navitia/journeys?${q}`, { ttl: 60, daily: 20000, quota: "navitia" });
  if (!r.data?.journeys?.length) return null;
  return r.data.journeys.map((j: any): Itinerary => {
    const legs: Leg[] = (j.sections ?? []).filter((x: any) => x.type !== "waiting").map((x: any) => {
      const ride = x.type === "public_transport";
      const code = x.links?.find((l: any) => l.type === "line")?.id?.replace(/^line:/, "");
      return {
        type: ride ? "ride" : "walk", from: x.from?.name ?? "", to: x.to?.name ?? "",
        start: toEpoch(x.departure_date_time), end: toEpoch(x.arrival_date_time),
        line: ride ? s.lineById.get(code) : undefined, dest: x.display_informations?.direction,
        stops: x.stop_date_times?.map((t: any) => t.stop_point?.name),
        geometry: x.geojson?.coordinates ?? [],
      };
    });
    return { departure: toEpoch(j.departure_date_time), arrival: toEpoch(j.arrival_date_time), duration: j.duration, transfers: j.nb_transfers, walk: j.durations?.walking ?? 0, legs, tags: [] };
  });
}
