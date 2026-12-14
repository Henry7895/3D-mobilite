import { buildStore, type Store } from "../server/store";
import type { Network } from "../types";
import { setTimeZone } from "../server/time";
import { GET as track } from "../api/track";
import { GET as meta } from "../api/meta";
import { GET as vehicles } from "../api/vehicles";
import { GET as patterns } from "../api/patterns";
import { GET as pattern } from "../api/pattern";
import { GET as line } from "../api/line";
import { GET as network } from "../api/network";
import { GET as stops } from "../api/stops";
import { GET as stop } from "../api/stop";
import { GET as traffic } from "../api/traffic";
import { GET as journeys } from "../api/journeys";
import { GET as geocode } from "../api/geocode";
import { GET as commune } from "../api/commune";

const routes: Record<string, (s: Store, q: URLSearchParams) => unknown> = { meta, vehicles, patterns, pattern, line, network, stops, stop, traffic, journeys, geocode, commune, track };
let base = "", city = "idf";
let store: Promise<Store> | null = null;
let net: Network;

async function json<T>(file: string): Promise<T> {
  const res = await fetch(`${base}/data/${city}/${file}`);
  if (!res.ok) throw new Error(`Données introuvables (${file}) : la préparation GitHub a-t-elle réussi ?`);
  return res.json();
}
/** Réseau ferré d'abord, bus ensuite en arrière-plan (les index existants ne changent pas). */
async function load() {
  net = await json<Network>("rail.json");
  setTimeZone(net.meta.tz);
  const first = buildStore(net);
  json<Pick<Network, "patterns" | "profiles" | "trips">>("bus.json").then((bus) => {
    for (const k of ["patterns", "profiles", "trips"] as const) for (const x of bus[k]) (net[k] as unknown[]).push(x);
    store = Promise.resolve(buildStore(net));
    postMessage({ busReady: true });
  }).catch(() => postMessage({ busFailed: true }));
  return first;
}

onmessage = async (e: MessageEvent<{ id: number; url: string; base: string; city: string; prim?: string }>) => {
  (globalThis as { primProxy?: string }).primProxy = e.data.prim;
  const { id, url } = e.data;
  base = e.data.base; city = e.data.city;
  try {
    store ??= load();
    const u = new URL(url, "http://x");
    const body = await routes[u.pathname.replace("/api/", "")](await store, u.searchParams);
    postMessage({ id, body });
  } catch (err) {
    if (!net) store = null;
    postMessage({ id, error: (err as Error).message });
  }
};
