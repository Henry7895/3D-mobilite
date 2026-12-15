// Prochains passages PRIM (SIRI Lite) -> positions ESTIMÉES. Aucun GPS n'est disponible.
import type { Store } from "./store";
import type { Vehicle } from "../types";
import { prim, proxy } from "./prim";

type Val = { value?: string } | undefined;
export interface Call { StopPointRef?: Val; ExpectedArrivalTime?: string; ExpectedDepartureTime?: string; AimedArrivalTime?: string; AimedDepartureTime?: string; DepartureStatus?: string; ArrivalStatus?: string }
export interface Journey { LineRef?: Val; DatedVehicleJourneyRef?: Val; DestinationRef?: Val; DestinationName?: { value?: string }[]; EstimatedCalls?: { EstimatedCall?: Call[] } }

export const lineCode = (ref?: string) => ref?.match(/Line::(C\w+):/)?.[1];
export function stopFromRef(s: Store, ref?: string) {
  const m = ref?.match(/:(Q|SP|BP):(\d+):?$/);
  if (!m) return undefined;
  return s.stopByCode.get(`${m[1] === "SP" ? "SP" : "Q"}:${m[2]}`);
}

export function parseJourneys(json: any): Journey[] {
  const deliveries = json?.Siri?.ServiceDelivery?.EstimatedTimetableDelivery ?? [];
  return deliveries.flatMap((d: any) => (d.EstimatedJourneyVersionFrame ?? []).flatMap((f: any) => f.EstimatedVehicleJourney ?? []));
}

const HORIZON = 150;

export function place(s: Store, j: Journey, now: number, updated: number): Vehicle | null {
  const code = lineCode(j.LineRef?.value);
  const line = code ? s.lineById.get(`IDFM:${code}`) : undefined;
  if (line === undefined) return null;
  const calls = (j.EstimatedCalls?.EstimatedCall ?? [])
    .map((c) => ({
      stop: stopFromRef(s, c.StopPointRef?.value),
      t: Date.parse(c.ExpectedArrivalTime ?? c.ExpectedDepartureTime ?? ""),
      aimed: Date.parse(c.AimedArrivalTime ?? c.AimedDepartureTime ?? ""),
      cancelled: c.DepartureStatus === "cancelled" || c.ArrivalStatus === "cancelled",
    }))
    .filter((c): c is { stop: number; t: number; aimed: number; cancelled: boolean } => c.stop !== undefined && !Number.isNaN(c.t) && !c.cancelled)
    .sort((a, b) => a.t - b.t);
  const first = calls.findIndex((c) => c.t >= now - 20_000);
  if (first < 0) return null;
  const upcoming = calls.slice(first);
  const dest = stopFromRef(s, j.DestinationRef?.value);
  const at = (p: number, stop: number, from = 0) => s.patterns[p].stops.findIndex((x, i) => i >= from && s.stationOf(x) === s.stationOf(stop));
  let best = -1, idx = -1, score = -1;
  for (const p of s.linePatterns[line]) {
    const i = at(p, upcoming[0].stop);
    if (i < 0) continue;
    const stops = s.patterns[p].stops;
    let sc = 0;
    if (upcoming[1]) { if (at(p, upcoming[1].stop, i + 1) < 0) continue; sc += 2; }
    else if (dest === undefined) continue; // sens impossible à déterminer : on n'invente pas
    if (dest !== undefined && s.stationOf(stops[stops.length - 1]) === s.stationOf(dest)) sc += 4;
    else if (!upcoming[1]) continue;
    if (sc > score) { score = sc; best = p; idx = i; }
  }
  if (best < 0 || idx === 0) return null; // pas encore parti du terminus
  const pat = s.patterns[best], typ = s.typical[best];
  const seg = Math.max(30, typ[idx] - typ[idx - 1]);
  const eta = Math.max(0, (upcoming[0].t - now) / 1000);
  if (eta > seg + 90) return null; // trop loin pour être situé honnêtement
  const d = pat.dist[idx - 1] + (1 - Math.min(1, eta / seg)) * (pat.dist[idx] - pat.dist[idx - 1]);
  const k = [0, Math.round(d)];
  let cursor = idx;
  for (const c of upcoming) {
    const i = at(best, c.stop, cursor);
    if (i < 0) continue;
    cursor = i + 1;
    const t = Math.max(Math.round((c.t - now) / 1000), k[k.length - 2] + 1);
    k.push(t, pat.dist[i]);
    if (t > HORIZON) break;
  }
  const { aimed, t } = upcoming[0];
  return {
    id: `rt:${line}:${j.DatedVehicleJourneyRef?.value ?? `${best}:${Math.round(t / 1000)}`}`,
    line, pattern: best, src: "rt", next: pat.stops[idx], dest: j.DestinationName?.[0]?.value ?? pat.head,
    delay: Number.isNaN(aimed) ? null : Math.round((t - aimed) / 1000), at: now, updated, k,
  };
}

const memo = new Map<string, { key: number; journeys: Journey[] }>();
async function fetchTimetable(ref: string, ttl: number) {
  const r = await prim<unknown>(`/estimated-timetable?LineRef=${encodeURIComponent(ref)}`, {
    ttl, daily: Number(process.env.PRIM_ET_DAILY_LIMIT) || 1000, quota: "estimated-timetable",
  });
  let m = memo.get(ref);
  if (r.data && m?.key !== r.fetchedAt) memo.set(ref, (m = { key: r.fetchedAt!, journeys: parseJourneys(r.data) }));
  return { journeys: r.data ? m!.journeys : [], fetchedAt: r.fetchedAt, error: r.error };
}

/** `lines` : lignes visibles à l'écran (avec le relais, le flux régional entier serait trop lourd pour un téléphone). */
export async function realtimeJourneys(s: Store, lines: number[] = []) {
  if (s.meta.demo) return { journeys: [] as Journey[], fetchedAt: null, error: "Mode démonstration : temps réel désactivé" };
  if (!proxy()) return fetchTimetable("ALL", Math.max(60, Number(process.env.PRIM_ET_TTL_SECONDS) || 90));
  const codes = lines.map((l) => s.lines[l].id.match(/^IDFM:(C\w+)$/)?.[1]).filter(Boolean);
  if (!codes.length) return { journeys: [] as Journey[], fetchedAt: null, error: "Zoomez pour obtenir les positions corrigées en temps réel" };
  const all = await Promise.all(codes.map((c) => fetchTimetable(`STIF:Line::${c}:`, 120)));
  return {
    journeys: all.flatMap((r) => r.journeys),
    fetchedAt: all.reduce<number | null>((a, r) => (r.fetchedAt && (!a || r.fetchedAt < a) ? r.fetchedAt : a), null),
    error: all.find((r) => r.error)?.error ?? null,
  };
}
