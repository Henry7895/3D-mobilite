// Fiche d'un arrêt : lignes, passages (temps réel si possible), correspondances
import { route, int } from "@/lib/server/api";
import { linesAt, nearbyStops } from "@/lib/server/store";
import { scheduledDepartures, type Departure } from "@/lib/server/schedule";
import { prim, hasKey } from "@/lib/server/prim";
import { lineCode } from "@/lib/server/realtime";

export const GET = route("stop", async (s, q) => {
  const i = int(q.get("id"), s.stops.length);
  const st = s.stops[i];
  const around = nearbyStops(s, st.lon, st.lat, 250);
  const own = new Set([i, ...(s.children.get(i) ?? []), ...around.filter((x) => s.stops[x.stop].name === st.name).map((x) => x.stop)]);
  const lines = [...new Set([...own].flatMap((x) => linesAt(s, x)))];
  const transfers = [...new Set(around.flatMap((x) => linesAt(s, x.stop)))].filter((l) => !lines.includes(l));
  const now = Date.now();
  let departures: Departure[] = [], error: string | null = null;
  const code = st.id.match(/(\d+)$/)?.[1];
  if (!s.meta.demo && hasKey() && code) {
    const ref = st.station ? `STIF:StopArea:SP:${code}:` : `STIF:StopPoint:Q:${code}:`;
    const r = await prim<any>(`/stop-monitoring?MonitoringRef=${encodeURIComponent(ref)}`, { ttl: 40, daily: 20000, quota: "stop-monitoring" });
    error = r.error;
    departures = (r.data?.Siri?.ServiceDelivery?.StopMonitoringDelivery?.[0]?.MonitoredStopVisit ?? []).flatMap((v: any): Departure[] => {
      const j = v.MonitoredVehicleJourney, c = j?.MonitoredCall;
      const time = Date.parse(c?.ExpectedDepartureTime ?? c?.ExpectedArrivalTime ?? "");
      const line = s.lineById.get(`IDFM:${lineCode(j?.LineRef?.value)}`);
      return line === undefined || !(time >= now - 30_000) ? [] : [{ line, dest: j.DestinationName?.[0]?.value ?? "", time, src: "rt",
        aimed: Date.parse(c.AimedDepartureTime ?? c.AimedArrivalTime ?? "") || undefined,
        cancelled: c.DepartureStatus === "cancelled" || c.ArrivalStatus === "cancelled" || undefined }];
    }).sort((a: Departure, b: Departure) => a.time - b.time).slice(0, 20);
  }
  // Complète avec le théorique pour les lignes sans temps réel
  const covered = new Set(departures.map((d) => d.line));
  departures = [...departures, ...scheduledDepartures(s, own, now, 120).filter((d) => !covered.has(d.line))].sort((a, b) => a.time - b.time).slice(0, 60);
  return { i, name: st.name, lon: st.lon, lat: st.lat, lines, transfers, departures, realtimeError: error };
});
