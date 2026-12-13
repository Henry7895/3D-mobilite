import type { Alert } from "../types";
import type { Store } from "./store";
import { prim } from "./prim";

const strip = (h = "") => h.replace(/<br\s*\/?>|<\/p>/gi, "\n").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "’").replace(/&eacute;/g, "é").replace(/&egrave;/g, "è").trim().slice(0, 1500);
/** "20261212T153000" (heure de Paris) -> "2026-12-12T15:30" */
const when = (v?: string) => (v ? v.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d).*/, "$1-$2-$3T$4:$5") : null);

export function parseBulk(json: any): Alert[] {
  const lines = new Map<string, Set<string>>(), areas = new Map<string, Set<string>>();
  for (const l of json?.lines ?? []) {
    const id = String(l.id ?? "").replace(/^line:/, "");
    for (const o of l.impactedObjects ?? []) for (const d of o.disruptionIds ?? []) {
      (lines.get(d) ?? lines.set(d, new Set()).get(d)!).add(id);
      if (o.type !== "line" && o.name) (areas.get(d) ?? areas.set(d, new Set()).get(d)!).add(o.name);
    }
  }
  const now = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Paris" }).replace(" ", "T").slice(0, 16);
  return (json?.disruptions ?? []).flatMap((d: any): Alert[] => {
    const periods = (d.applicationPeriods ?? []).map((p: any) => ({ begin: when(p.begin), end: when(p.end) }));
    const current = periods.find((p: any) => (!p.begin || p.begin <= now) && (!p.end || p.end >= now));
    if (periods.length && !current) return [];
    return [{
      id: String(d.id), title: strip(d.title) || "Information trafic", message: strip(d.message ?? d.shortMessage),
      kind: d.cause === "TRAVAUX" ? "Travaux" : d.cause === "PERTURBATION" ? "Perturbation" : d.cause ?? "Information",
      severity: d.severity === "BLOQUANTE" ? "bloquant" : d.severity === "PERTURBEE" ? "perturbe" : "info",
      lineIds: [...(lines.get(d.id) ?? [])], area: [...(areas.get(d.id) ?? [])].slice(0, 6).join(", "),
      published: when(d.lastUpdate), begin: current?.begin ?? null, end: current?.end ?? null,
    }];
  });
}

export async function getAlerts(s: Store): Promise<{ alerts: Alert[]; fetchedAt: number | null; error: string | null }> {
  if (s.meta.demo) return {
    fetchedAt: Date.now(), error: null,
    alerts: [{ id: "demo-1", title: "DÉMO — Alerte fictive sur la ligne DM", message: "Exemple inventé pour montrer l'affichage. Aucune perturbation réelle.", kind: "Démonstration", severity: "perturbe", lineIds: ["D-M"], area: "Réseau fictif", published: null, begin: null, end: null }],
  };
  const r = await prim<unknown>("/disruptions_bulk/disruptions/v2", { ttl: 120, daily: 1000, quota: "disruptions" });
  return { alerts: r.data ? parseBulk(r.data) : [], fetchedAt: r.fetchedAt, error: r.error };
}
