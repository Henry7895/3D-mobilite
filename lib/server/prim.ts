// Seul module qui touche la clé PRIM.
import { count, log } from "./log";
import { paris } from "./time";

const BASE = "https://prim.iledefrance-mobilites.fr/marketplace";
/** Version GitHub : la clé reste dans un relais personnel (relais/prim.js), jamais dans le site. */
export const proxy = () => ((globalThis as { primProxy?: string }).primProxy ?? "").replace(/\/$/, "");
export const hasKey = () => Boolean(proxy() || process.env.PRIM_API_KEY);

interface Entry { data?: unknown; at: number; retryAt: number; fails: number; error: string | null; pending?: Promise<void>; day: number; used: number }
const g = globalThis as unknown as { __prim?: Map<string, Entry> };
const cache = (g.__prim ??= new Map());

export interface Result<T> { data: T | null; fetchedAt: number | null; error: string | null }

/** Cache + quota quotidien par API + recul exponentiel. Sert la dernière réponse connue (10 min max). */
export async function prim<T>(path: string, opts: { ttl: number; daily: number; quota: string }): Promise<Result<T>> {
  if (!hasKey()) return { data: null, fetchedAt: null, error: "Clé PRIM absente" };
  const now = Date.now();
  if (cache.size > 500) for (const [k, v] of cache) if (!k.startsWith("quota:") && now - v.at > 600_000) cache.delete(k);
  const q = cache.get("quota:" + opts.quota) ?? { at: 0, retryAt: 0, fails: 0, error: null, day: 0, used: 0 };
  cache.set("quota:" + opts.quota, q);
  const e: Entry = cache.get(path) ?? { at: 0, retryAt: 0, fails: 0, error: null, day: 0, used: 0 };
  cache.set(path, e);
  if (now - e.at > opts.ttl * 1000 && now >= e.retryAt && !e.pending) {
    const day = paris(now).ymd;
    if (q.day !== day) { q.day = day; q.used = 0; }
    if (q.used >= opts.daily) e.error = "Quota quotidien atteint";
    else {
      q.used++; count("prim_requests");
      e.pending = (async () => {
        try {
          const res = await fetch(`${proxy() || BASE}${path}`, { headers: proxy() ? { accept: "application/json" } : { apikey: process.env.PRIM_API_KEY!, accept: "application/json" }, signal: AbortSignal.timeout(25_000), cache: "no-store" });
          if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? `HTTP ${res.status} : clé refusée ou API non souscrite` : `HTTP ${res.status}`);
          e.data = await res.json(); e.at = Date.now(); e.fails = 0; e.error = null;
        } catch (err) {
          e.fails++; e.error = err instanceof Error ? err.message : "Erreur réseau";
          e.retryAt = Date.now() + Math.min(900, 30 * 2 ** e.fails) * 1000;
          count("prim_errors"); log("warn", "prim_error", { api: opts.quota, error: e.error });
        } finally { e.pending = undefined; }
      })();
    }
  }
  if (e.pending) await e.pending;
  const fresh = e.data !== undefined && now - e.at < 600_000;
  return { data: fresh ? (e.data as T) : null, fetchedAt: fresh ? e.at : null, error: e.error };
}
