// Relève l'info trafic PRIM. La clé vient du secret du dépôt et n'est jamais publiée.
import fs from "node:fs";
const res = await fetch("https://prim.iledefrance-mobilites.fr/marketplace/disruptions_bulk/disruptions/v2", {
  headers: { apikey: process.env.PRIM_API_KEY, accept: "application/json" }, signal: AbortSignal.timeout(60_000),
});
if (!res.ok) throw new Error(`PRIM a répondu HTTP ${res.status}`);
const data = await res.json();
if (!Array.isArray(data.disruptions)) throw new Error("Réponse inattendue : " + Object.keys(data).join(", "));
fs.mkdirSync("trafic", { recursive: true });
fs.writeFileSync("trafic/traffic.json", JSON.stringify({ fetchedAt: Date.now(), data }));
console.log(data.disruptions.length, "perturbations");
