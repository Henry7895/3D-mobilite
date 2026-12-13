// Données fictives pour les essais : la même démo rangée sous deux villes
import fs from "node:fs";
import { execFileSync } from "node:child_process";
execFileSync(process.execPath, ["scripts/demo-data.mjs"], { stdio: "inherit" });
const all = JSON.parse(fs.readFileSync("cities.json", "utf8")).slice(0, 2);
for (const c of all) execFileSync(process.execPath, ["scripts/split-data.mjs", "data/demo", `public/data/${c.id}`]);
fs.writeFileSync("public/data/cities.json", JSON.stringify(all.map(({ url, ...c }) => c)));
