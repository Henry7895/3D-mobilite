export const counters: Record<string, number> = {};
export const count = (k: string) => { counters[k] = (counters[k] ?? 0) + 1; };
export function log(level: "info" | "warn" | "error", event: string, data: Record<string, unknown> = {}) {
  console[level](JSON.stringify({ t: new Date().toISOString(), level, event, ...data }));
}
