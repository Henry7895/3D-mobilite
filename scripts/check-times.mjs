// Contrôle : relit stop_times.txt et vérifie que chaque heure officielle se retrouve dans le réseau compilé.
//   node scripts/check-times.mjs <gtfs.zip> <network.json>
import path from "node:path";
import fs from "node:fs";
import readline from "node:readline";
import yauzl from "yauzl";

const [zipPath, netPath] = process.argv.slice(2);
const net = JSON.parse(fs.readFileSync(netPath, "utf8"));
const zip = await new Promise((ok, ko) => yauzl.open(zipPath, { lazyEntries: true, autoClose: false }, (e, z) => (e ? ko(e) : ok(z))));
const entries = new Map();
await new Promise((ok, ko) => { zip.on("entry", (e) => { entries.set(path.basename(e.fileName), e); zip.readEntry(); }); zip.on("end", ok); zip.on("error", ko); zip.readEntry(); });
async function each(name, fn) {
  if (!entries.has(name)) return;
  const stream = await new Promise((ok, ko) => zip.openReadStream(entries.get(name), (e, s) => (e ? ko(e) : ok(s))));
  let head;
  for await (const line of readline.createInterface({ input: stream, crlfDelay: Infinity })) {
    if (!line) continue;
    const c = (line.match(/("(?:[^"]|"")*"|[^,]*)(,|$)/g) ?? []).map((x) => x.replace(/,$/, "").replace(/^"|"$/g, "").replace(/""/g, '"'));
    if (!head) head = Object.fromEntries(c.map((h, i) => [h.replace(/^\uFEFF/, "").trim(), i]));
    else fn((k) => c[head[k]] ?? "");
  }
}
const sec = (t) => { const [h, m, s] = t.split(":"); return +h * 3600 + +m * 60 + +s; };
const trips = new Map(), byFreq = new Set();
await each("frequencies.txt", (g) => byFreq.add(g("trip_id")));
await each("stop_times.txt", (g) => {
  const t = g("departure_time") || g("arrival_time");
  (trips.get(g("trip_id")) ?? trips.set(g("trip_id"), []).get(g("trip_id"))).push([+g("stop_sequence"), g("stop_id"), t ? sec(t) : null, g("arrival_time") ? sec(g("arrival_time")) : null]);
});
const compiled = new Map();
for (let i = 0; i < net.trips.length; i += 4) {
  const [p, , start, f] = net.trips.slice(i, i + 4);
  const key = net.patterns[p].stops.map((s) => net.stops[s].id).join() + "@" + start;
  (compiled.get(key) ?? compiled.set(key, []).get(key)).push(net.profiles[f].map((o) => start + o));
}
let checked = 0, wrong = 0, sample = "";
for (const [id, rows] of trips) {
  if (byFreq.has(id)) continue;
  rows.sort((a, b) => a[0] - b[0]);
  while (rows.length && rows[0][2] === null) rows.shift();
  while (rows.length && rows.at(-1)[2] === null) rows.pop();
  if (rows.length < 2) continue;
  if (rows.at(-1)[3] !== null) rows.at(-1)[2] = rows.at(-1)[3];
  checked++;
  const list = compiled.get(rows.map((r) => r[1]).join() + "@" + rows[0][2]) ?? [];
  if (!list.some((times) => rows.every((r, n) => r[2] === null || Math.floor(times[n] / 60) === Math.floor(r[2] / 60)))) { wrong++; sample ||= id; }
}
zip.close();
console.log(`Contrôle des horaires : ${checked} courses relues, ${wrong} écart(s)${sample ? ` (ex. ${sample})` : ""}.`);
if (wrong) process.exitCode = 1;
