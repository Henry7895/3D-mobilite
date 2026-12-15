import type { Store } from "./store";
import { MODES, type Vehicle } from "../types";
import { scheduledVehicles } from "./schedule";
import { place, realtimeJourneys } from "./realtime";

let snap: { at: number; all: Vehicle[]; rt: { fetchedAt: number | null; error: string | null; journeys: number }; key: string } | null = null;

/** Instantané de toute la région, partagé entre les visiteurs pendant 5 s */
export async function snapshot(s: Store, lines: number[] = []) {
  const now = Date.now(), key = lines.join();
  if (snap && snap.key === key && now - snap.at < 5000) return snap;
  const r = await realtimeJourneys(s, lines);
  const live = new Map<string, Vehicle>();
  for (const j of r.journeys) { const v = place(s, j, now, r.fetchedAt!); if (v) live.set(v.id, v); }
  const covered = new Set([...live.values()].map((v) => v.line)); // pas de doublon théorique
  const all = [...live.values(), ...scheduledVehicles(s, now, (l) => !covered.has(l))];
  snap = { at: now, key, all, rt: { fetchedAt: r.fetchedAt, error: r.error, journeys: r.journeys.length } };
  return snap;
}

export function stats(s: Store, all: Vehicle[]) {
  const byMode = Object.fromEntries(MODES.map((m) => [m, 0]));
  const lines = new Set<number>();
  let rt = 0;
  for (const v of all) { byMode[s.lines[v.line].mode]++; lines.add(v.line); if (v.src === "rt") rt++; }
  return { total: all.length, byMode, lines: lines.size, estimatedRealtime: rt, theoretical: all.length - rt, gps: 0 };
}
