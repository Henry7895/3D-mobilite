import type { Store } from "./store";
import type { Vehicle } from "../types";
import { paris } from "./time";

export function serviceActive(s: Store, idx: number, ymd: number, weekday: number) {
  const v = s.services[idx];
  if (v.del.includes(ymd)) return false;
  if (v.add.includes(ymd)) return true;
  return ymd >= v.start && ymd <= v.end && (v.days & (1 << weekday)) !== 0;
}
/** Jour de service courant, plus la veille pour les courses après minuit */
export function serviceDays(now: number) {
  const today = paris(now), prev = paris(now - 86_400_000), next = paris(now + 86_400_000);
  return [
    { ymd: today.ymd, weekday: today.weekday, sec: today.sec, tag: "d" },
    { ymd: prev.ymd, weekday: prev.weekday, sec: today.sec + 86400, tag: "v" },
    { ymd: next.ymd, weekday: next.weekday, sec: today.sec - 86400, tag: "n" },
  ];
}

const HORIZON = 150; // secondes de trajectoire envoyées au navigateur

export function scheduledVehicles(s: Store, now: number, accept: (line: number) => boolean): Vehicle[] {
  const out: Vehicle[] = [];
  for (const day of serviceDays(now)) {
    for (const t of s.buckets[Math.floor(day.sec / 3600)] ?? []) {
      const p = s.trips[t * 4], start = s.trips[t * 4 + 2];
      const rel = day.sec - start;
      if (rel < 0 || rel >= s.dur[t]) continue;
      const pat = s.patterns[p];
      if (!accept(pat.line) || !serviceActive(s, s.trips[t * 4 + 1], day.ymd, day.weekday)) continue;
      const off = s.profiles[s.trips[t * 4 + 3]];
      let i = 1; while (i < off.length - 1 && off[i] <= rel) i++;
      // durée d'arrêt illustrative (le GTFS est arrondi à la minute)
      const max = s.lines[pat.line].mode === "bus" ? 18 : 35;
      const dwell = (n: number) => (n <= 0 || n >= off.length - 1 ? 0 : Math.min(max, Math.round((off[n] - off[n - 1]) * 0.35)));
      const arrive = off[i] - dwell(i), span = arrive - off[i - 1];
      const stopped = rel >= arrive && i < off.length - 1;
      const x = stopped || span <= 0 ? 1 : Math.min(1, (rel - off[i - 1]) / span);
      const d = pat.dist[i - 1] + (stopped ? 1 : x) * (pat.dist[i] - pat.dist[i - 1]);
      const k = [0, Math.round(d)];
      for (let j = i; j < off.length; j++) {
        const a = off[j] - dwell(j) - rel;
        if (a > 0) k.push(a, pat.dist[j]);
        if (j < off.length - 1) k.push(off[j] - rel, pat.dist[j]);
        if (j - i >= 3 && off[j] - rel > HORIZON) break;
      }
      out.push({ id: `th:${t}:${day.tag}`, line: pat.line, pattern: p, src: "th", next: pat.stops[i], dest: pat.head, delay: null, at: now, updated: now, k });
    }
  }
  return out;
}

export interface Departure { line: number; dest: string; time: number; src: "rt" | "th"; aimed?: number; cancelled?: boolean }
export function scheduledDepartures(s: Store, stopSet: Set<number>, now: number, limit = 20): Departure[] {
  const out: Departure[] = [];
  const patterns = new Set([...stopSet].flatMap((i) => s.stopPatterns[i]));
  for (const p of patterns) {
    const pat = s.patterns[p];
    const at = pat.stops.findIndex((x) => stopSet.has(x));
    if (at < 0 || at === pat.stops.length - 1) continue;
    for (const day of serviceDays(now)) for (const t of s.patternTrips[p]) {
      const time = s.trips[t * 4 + 2] + s.profiles[s.trips[t * 4 + 3]][at] - day.sec;
      if (time >= 0 && time < 5400 && serviceActive(s, s.trips[t * 4 + 1], day.ymd, day.weekday))
        out.push({ line: pat.line, dest: pat.head, time: now + time * 1000, src: "th" });
    }
  }
  out.sort((a, b) => a.time - b.time);
  // deux parcours peuvent décrire le même passage : on ne l'affiche qu'une fois
  return out.filter((d, n) => !out.slice(Math.max(0, n - 8), n).some((o) => o.line === d.line && o.dest === d.dest && Math.abs(o.time - d.time) < 1000)).slice(0, limit);
}
