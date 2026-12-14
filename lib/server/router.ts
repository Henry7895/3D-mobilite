// Calculateur RAPTOR sur les horaires théoriques (utilisé sans clé PRIM, ou en repli).
import { nearbyStops, type Store } from "./store";
import { serviceActive } from "./schedule";
import { paris } from "./time";
import { meters, slice, type LL } from "../geo";

const SPEED = 1.2, DETOUR = 1.3;
export const walkSec = (m: number) => Math.round((m * DETOUR) / SPEED);

export interface Leg { type: "walk" | "ride"; from: string; to: string; start: number; end: number; line?: number; dest?: string; stops?: string[]; times?: number[]; fromStop?: number; geometry: LL[] }
export interface Itinerary { departure: number; arrival: number; duration: number; transfers: number; walk: number; legs: Leg[]; tags: string[] }

type Label = { t: number; from: number; pattern?: number; trip?: number; board?: number; alight?: number };

function search(s: Store, origin: LL, dest: LL, depart: number, day: { ymd: number; weekday: number }, radius: number, footpaths: boolean) {
  const INF = 1e9, n = s.stops.length;
  const best = new Int32Array(n).fill(INF);
  const rounds: Map<number, Label>[] = [new Map()];
  let marked = new Set<number>();
  for (const { stop, m } of nearbyStops(s, origin[0], origin[1], radius).slice(0, 40)) {
    const t = depart + walkSec(m);
    rounds[0].set(stop, { t, from: -1 }); best[stop] = t; marked.add(stop);
  }
  const egress = new Map(nearbyStops(s, dest[0], dest[1], radius).slice(0, 40).map((x) => [x.stop, walkSec(x.m)]));
  let target = INF;
  const found: { round: number; stop: number; arrival: number }[] = [];
  const offsets = (t: number) => s.profiles[s.trips[t * 4 + 3]];

  for (let k = 1; k <= 4 && marked.size; k++) {
    const prev = rounds[k - 1], cur = new Map<number, Label>(); rounds.push(cur);
    const queue = new Map<number, number>();
    for (const stop of marked) for (const p of s.stopPatterns[stop]) {
      const i = s.patterns[p].stops.indexOf(stop);
      if (i < (queue.get(p) ?? 1e9)) queue.set(p, i);
    }
    const next = new Set<number>();
    for (const [p, from] of queue) {
      const stops = s.patterns[p].stops;
      let trip = -1, board = -1, bfrom = -1;
      for (let i = from; i < stops.length; i++) {
        const st = stops[i];
        if (trip >= 0) {
          const arr = s.trips[trip * 4 + 2] + offsets(trip)[i];
          if (arr < Math.min(best[st], target)) { best[st] = arr; cur.set(st, { t: arr, from: bfrom, pattern: p, trip, board, alight: i }); next.add(st); }
        }
        const ready = prev.get(st);
        if (ready && (trip < 0 || ready.t + 60 <= s.trips[trip * 4 + 2] + offsets(trip)[i])) {
          const list = s.patternTrips[p], want = ready.t + (k > 1 ? 60 : 0);
          let lo = 0, hi = list.length;
          const floor = want - s.typical[p][i] * 1.6 - 600;
          while (lo < hi) { const m = (lo + hi) >> 1; if (s.trips[list[m] * 4 + 2] < floor) lo = m + 1; else hi = m; }
          let pick = -1, when = INF;
          for (let j = lo; j < list.length; j++) {
            const t = list[j], start = s.trips[t * 4 + 2];
            if (start > when) break;
            const dep = start + offsets(t)[i];
            if (dep >= want && dep < when && serviceActive(s, s.trips[t * 4 + 1], day.ymd, day.weekday)) { pick = t; when = dep; }
          }
          if (pick >= 0 && (trip < 0 || when < s.trips[trip * 4 + 2] + offsets(trip)[i])) { trip = pick; board = i; bfrom = st; }
        }
      }
    }
    if (footpaths) for (const st of [...next]) {
      const base = cur.get(st)!.t, a = s.stops[st];
      for (const { stop, m } of nearbyStops(s, a.lon, a.lat, 300)) {
        const t = base + walkSec(m) + 60;
        if (stop !== st && t < Math.min(best[stop], target)) { best[stop] = t; cur.set(stop, { t, from: st }); next.add(stop); }
      }
    }
    let win: { stop: number; arrival: number } | null = null;
    for (const st of next) {
      const e = egress.get(st);
      if (e !== undefined && cur.get(st)!.t + e < target) { target = cur.get(st)!.t + e; win = { stop: st, arrival: target }; }
    }
    if (win) found.push({ round: k, ...win });
    marked = next;
  }
  return { rounds, found };
}

function build(s: Store, rounds: Map<number, Label>[], hit: { round: number; stop: number; arrival: number }, origin: LL, dest: LL, depart: number, epoch0: number): Itinerary {
  const legs: Leg[] = [];
  const ll = (i: number): LL => [s.stops[i].lon, s.stops[i].lat];
  const ep = (sec: number) => epoch0 + sec * 1000;
  let stop = hit.stop, k = hit.round;
  legs.push({ type: "walk", from: s.stops[stop].name, to: "Arrivée", start: ep(rounds[k].get(stop)!.t), end: ep(hit.arrival), geometry: [ll(stop), dest] });
  while (k > 0) {
    const l = rounds[k].get(stop)!;
    if (l.pattern === undefined) {
      legs.unshift({ type: "walk", from: s.stops[l.from].name, to: s.stops[stop].name, start: ep(rounds[k].get(l.from)!.t), end: ep(l.t), geometry: [ll(l.from), ll(stop)] });
      stop = l.from; continue;
    }
    const pat = s.patterns[l.pattern], cum = s.cum[l.pattern];
    const off = s.profiles[s.trips[l.trip! * 4 + 3]], start = s.trips[l.trip! * 4 + 2];
    legs.unshift({
      type: "ride", line: pat.line, dest: pat.head, from: s.stops[l.from].name, to: s.stops[stop].name,
      start: ep(start + off[l.board!]), end: ep(start + off[l.alight!]),
      stops: pat.stops.slice(l.board!, l.alight! + 1).map((i) => s.stops[i].name),
      fromStop: pat.stops[l.board!],
      times: pat.stops.slice(l.board!, l.alight! + 1).map((_, n) => ep(start + off[l.board! + n])),
      geometry: slice(pat.shape, cum, pat.dist[l.board!], pat.dist[l.alight!]),
    });
    stop = l.from; k--;
  }
  // Partir au plus tard pour le premier véhicule
  const access = walkSec(meters(origin, ll(stop)));
  const firstRide = legs.find((l) => l.type === "ride")!;
  const before = legs.slice(0, legs.indexOf(firstRide)).reduce((a, l) => a + (l.end - l.start), 0);
  const leave = Math.max(ep(depart), firstRide.start - before - access * 1000);
  legs.unshift({ type: "walk", from: "Départ", to: s.stops[stop].name, start: leave, end: leave + access * 1000, geometry: [origin, ll(stop)] });
  const rides = legs.filter((l) => l.type === "ride").length;
  return {
    departure: leave, arrival: ep(hit.arrival), duration: Math.round((ep(hit.arrival) - leave) / 1000), transfers: rides - 1,
    walk: Math.round(legs.filter((l) => l.type === "walk").reduce((a, l) => a + (l.end - l.start), 0) / 1000),
    legs: legs.filter((l) => l.type === "ride" || l.end - l.start >= 30_000), tags: [],
  };
}

export function planDeparture(s: Store, origin: LL, dest: LL, when: number, wide = 1): Itinerary[] {
  const p = paris(when), midnight = Math.floor(when / 1000) * 1000 - p.sec * 1000;
  const days = [{ day: p, sec: p.sec, epoch0: midnight }];
  // avant 5 h, les trains et bus « de la veille » roulent encore (heures 24:00 et plus dans le GTFS)
  if (p.sec < 5 * 3600) days.push({ day: paris(when - 86_400_000), sec: p.sec + 86400, epoch0: midnight - 86_400_000 });
  const out: Itinerary[] = [];
  for (const { day, sec, epoch0 } of days) for (const [radius, foot, shift] of [[900, true, 0], [500, false, 0], [900, true, 600]] as const) {
    const depart = sec + shift;
    const { rounds, found } = search(s, origin, dest, depart, day, radius * wide, foot);
    for (const hit of found) out.push(build(s, rounds, hit, origin, dest, depart, epoch0));
  }
  return out;
}

export function choose(all: Itinerary[]) {
  if (!all.length) return [];
  const pick = (f: (a: Itinerary, b: Itinerary) => number) => [...all].sort(f)[0];
  const chosen = [
    ["Le plus rapide", pick((a, b) => a.arrival - b.arrival || a.duration - b.duration)],
    ["Moins de correspondances", pick((a, b) => a.transfers - b.transfers || a.arrival - b.arrival)],
    ["Moins de marche", pick((a, b) => a.walk - b.walk || a.arrival - b.arrival)],
  ] as const;
  const out: Itinerary[] = [];
  for (const [tag, it] of chosen) {
    const same = out.find((o) => o.departure === it.departure && o.arrival === it.arrival && o.legs.length === it.legs.length);
    if (same) same.tags.push(tag); else out.push({ ...it, tags: [tag] });
  }
  return out;
}

export function plan(s: Store, origin: LL, dest: LL, when: number, arriveBy: boolean) {
  if (!arriveBy) return choose(planDeparture(s, origin, dest, when));
  // Arrivée souhaitée : on recule l'heure de départ par paliers jusqu'à arriver à temps
  for (const back of [30, 45, 60, 75, 90, 120, 180]) {
    const ok = planDeparture(s, origin, dest, when - back * 60_000).filter((i) => i.arrival <= when);
    if (ok.length) return choose(ok.sort((a, b) => b.departure - a.departure).slice(0, 4));
  }
  return [];
}

/** Rien à l'heure demandée : on élargit la marche, puis on cherche plus tard (nuit, service terminé). */
export function fallback(s: Store, origin: LL, dest: LL, when: number): { list: Itinerary[]; note: string } {
  const wider = choose(planDeparture(s, origin, dest, when, 2.2));
  if (wider.length) return { list: wider, note: "Peu d’arrêts à proximité : la marche est plus longue que d’habitude." };
  for (let h = 1; h <= 10; h++) {
    const later = choose(planDeparture(s, origin, dest, when + h * 3_600_000, 2.2));
    if (later.length) return { list: later, note: "Aucun départ à l’heure demandée : voici les premiers trajets suivants." };
  }
  return { list: [], note: "" };
}
export function walkOnly(origin: LL, dest: LL, when: number): Itinerary | null {
  const m = meters(origin, dest);
  if (m > 2500) return null;
  const sec = walkSec(m);
  return { departure: when, arrival: when + sec * 1000, duration: sec, transfers: 0, walk: sec, tags: ["À pied"],
    legs: [{ type: "walk", from: "Départ", to: "Arrivée", start: when, end: when + sec * 1000, geometry: [origin, dest] }] };
}
