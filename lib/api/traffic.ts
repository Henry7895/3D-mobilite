import { route } from "@/lib/server/api";
import { getAlerts, parseBulk } from "@/lib/server/traffic";
export const GET = route("traffic", async (s, q) => {
  const url = q.get("feed");
  if (s.meta.demo || (s.meta.city ?? "idf") !== "idf") {
    return s.meta.demo ? getAlerts(s) : { alerts: [], fetchedAt: null, error: "Info trafic disponible pour Paris uniquement" };
  }
  // seule l'adresse du fichier publié par le dépôt est acceptée
  if (!url?.startsWith("https://raw.githubusercontent.com/")) return { alerts: [], fetchedAt: null, error: "Disponible sur le site publié par GitHub" };
  const res = await fetch(`${url}?t=${Math.floor(Date.now() / 300_000)}`).catch(() => null);
  if (!res?.ok) return { alerts: [], fetchedAt: null, error: "Pas encore configurée : ajoutez le secret PRIM_API_KEY et lancez « Info trafic » dans Actions" };
  const file = await res.json();
  return { alerts: parseBulk(file.data), fetchedAt: file.fetchedAt, error: null };
});
