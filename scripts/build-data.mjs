// Prépare chaque ville de cities.json. Une source en panne n'empêche pas les autres.
//   npm run data            toutes les villes      npm run data -- tours boston
import fs from "node:fs";
import { execFileSync } from "node:child_process";
const only = process.argv.slice(2);
const cities = JSON.parse(fs.readFileSync("cities.json", "utf8")).filter((c) => !only.length || only.includes(c.id));
const run = (args, env = {}) => execFileSync(process.execPath, ["--max-old-space-size=12000", ...args], { stdio: "inherit", env: { ...process.env, ...env } });
const ok = [];
fs.rmSync("public/data", { recursive: true, force: true });
for (const c of cities) {
  console.log(`\n=== ${c.name} ===`);
  const dir = `data/real/${c.id}`;
  try {
    run(["scripts/prepare-data.mjs"], { CITY: c.id, OUT_DIR: dir });
    try { run(["scripts/check-times.mjs", `${dir}/gtfs.zip`, `${dir}/network.json`]); }
    catch { console.log(`::warning::${c.name} : des horaires compilés diffèrent du fichier officiel (voir le journal)`); }
    run(["scripts/split-data.mjs", dir, `public/data/${c.id}`]);
    const { url, ...info } = c; ok.push(info);
  } catch { console.log(`::warning::${c.name} : préparation impossible, ville ignorée`); }
  fs.rmSync(dir, { recursive: true, force: true });
}
if (!ok.length) throw new Error("Aucune ville préparée");
fs.writeFileSync("public/data/cities.json", JSON.stringify(ok));
