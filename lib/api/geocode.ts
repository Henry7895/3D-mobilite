// Adresses et communes : géocodage IGN Géoplateforme (sans clé)
import { route } from "@/lib/server/api";
import { log } from "@/lib/server/log";
export const GET = route("geocode", async (_s, q) => {
  const term = (q.get("q") ?? "").trim().slice(0, 100);
  if (term.length < 3 || (_s.meta.tz ?? "Europe/Paris") !== "Europe/Paris") return []; // géocodage IGN : France seulement
  const c = _s.stops[_s.patterns[0].stops[0]];
  try {
    const res = await fetch(`https://data.geopf.fr/geocodage/search?${new URLSearchParams({ q: term, limit: "8", lat: String(c.lat), lon: String(c.lon) })}`, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return [];
    const json: any = await res.json();
    return (json.features ?? [])
      .filter((f: any) => Math.abs(f.geometry.coordinates[0] - c.lon) < 1.2 && Math.abs(f.geometry.coordinates[1] - c.lat) < 0.8)
      .slice(0, 5)
      .map((f: any) => ({ label: f.properties.label, type: f.properties.type, citycode: f.properties.citycode, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
  } catch (e) {
    log("warn", "geocode_unavailable", { error: String(e) });
    return [];
  }
});
