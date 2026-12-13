// Découpe network.json en public/data/rail.json (chargé d'abord) et bus.json (ensuite).
import fs from "node:fs";
const [dir = "data/real", out = "public/data/idf"] = process.argv.slice(2);
const n = JSON.parse(fs.readFileSync(`${dir}/network.json`, "utf8"));
const isBus = (p) => n.lines[p.line].mode === "bus";
const order = n.patterns.map((_, i) => i).sort((a, b) => isBus(n.patterns[a]) - isBus(n.patterns[b]));
const nRail = n.patterns.filter((p) => !isBus(p)).length;
const newP = new Map(order.map((old, i) => [old, i]));
const profiles = [], newF = new Map(), trips = [[], []];
for (const pass of [0, 1]) for (let i = 0; i < n.trips.length; i += 4) {
  const [p, service, start, f] = n.trips.slice(i, i + 4);
  if (Number(isBus(n.patterns[p])) !== pass) continue;
  if (!newF.has(f)) { newF.set(f, profiles.length); profiles.push(n.profiles[f]); }
  trips[pass].push(newP.get(p), service, start, newF.get(f));
}
let railProfiles = 0;
for (const i of trips[0].filter((_, k) => k % 4 === 3)) railProfiles = Math.max(railProfiles, i + 1);
const patterns = order.map((i) => n.patterns[i]);
fs.mkdirSync(out, { recursive: true });
const save = (f, o) => fs.writeFileSync(`${out}/${f}`, JSON.stringify(o));
save("rail.json", { ...n, patterns: patterns.slice(0, nRail), profiles: profiles.slice(0, railProfiles), trips: trips[0] });
save("bus.json", { patterns: patterns.slice(nRail), profiles: profiles.slice(railProfiles), trips: trips[1] });
for (const f of ["rail.json", "bus.json"]) console.log(f, (fs.statSync(`${out}/${f}`).size / 1e6).toFixed(1), "Mo");
