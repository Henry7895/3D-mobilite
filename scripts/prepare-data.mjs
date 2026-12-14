// Convertit le GTFS officiel d'Île-de-France Mobilités en un fichier compact : data/real/network.json
// Usage : npm run data            (télécharge)
//         npm run data -- x.zip   (fichier local)
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import yauzl from "yauzl";
import { simplify, projectStops, meters } from "./geo.mjs";

const CITY = JSON.parse(fs.readFileSync("cities.json", "utf8")).find((c) => c.id === (process.env.CITY || "idf"));
const URL_GTFS = CITY.url;
const OUT = process.env.OUT_DIR || "data/real";
fs.mkdirSync(OUT, { recursive: true });

let zipPath = process.argv[2];
if (!zipPath) {
  zipPath = path.join(OUT, "gtfs.zip");
  console.log("Téléchargement", URL_GTFS);
  const res = await fetch(URL_GTFS);
  if (!res.ok) throw new Error(`Téléchargement impossible : HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(zipPath));
}

const zip = await new Promise((ok, ko) => yauzl.open(zipPath, { lazyEntries: true, autoClose: false }, (e, z) => (e ? ko(e) : ok(z))));
const entries = new Map();
await new Promise((ok, ko) => {
  zip.on("entry", (e) => { entries.set(path.basename(e.fileName), e); zip.readEntry(); });
  zip.on("end", ok); zip.on("error", ko); zip.readEntry();
});

function splitCsv(line) {
  if (!line.includes('"')) return line.split(",");
  const out = []; let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur); return out;
}

async function each(name, fn, optional = false) {
  const entry = entries.get(name);
  if (!entry) { if (optional) return console.warn("absent :", name); throw new Error("Fichier manquant : " + name); }
  console.log("Lecture", name);
  const stream = await new Promise((ok, ko) => zip.openReadStream(entry, (e, s) => (e ? ko(e) : ok(s))));
  let head;
  for await (const line of readline.createInterface({ input: stream, crlfDelay: Infinity })) {
    if (!line) continue;
    const c = splitCsv(line);
    if (!head) { head = Object.fromEntries(c.map((h, i) => [h.replace(/^﻿/, "").trim(), i])); continue; }
    fn((k) => c[head[k]] ?? "");
  }
}

const agencies = new Map();
await each("agency.txt", (g) => agencies.set(g("agency_id"), g("agency_name")));

function modeOf(type, name) {
  const idf = CITY.id === "idf";
  if (type === 1 || (type >= 400 && type < 500)) return "metro";
  if (type === 0 || (type >= 900 && type < 1000) || (idf && /^T\d+[ab]?$/i.test(name))) return "tram";
  if (type === 2 || (type >= 100 && type < 200)) return idf && /^[A-E]$/.test(name) ? "rer" : "transilien";
  if (type === 3 || type === 11 || (type >= 200 && type < 300) || (type >= 700 && type < 800 && type !== 711) || type === 800) return "bus";
  return "other"; // navettes, bateaux, funiculaire, câble…
}
const lines = [], lineIdx = new Map();
await each("routes.txt", (g) => {
  const name = g("route_short_name") || g("route_long_name");
  lineIdx.set(g("route_id"), lines.length);
  lines.push({
    id: g("route_id"), name, long: g("route_long_name"),
    mode: modeOf(Number(g("route_type")), name),
    color: "#" + (g("route_color") || "64748b"), text: "#" + (g("route_text_color") || "ffffff"),
    operator: agencies.get(g("agency_id")) || "Non communiqué",
  });
});

const stops = [], stopIdx = new Map(), parentIds = [];
await each("stops.txt", (g) => {
  const type = Number(g("location_type") || 0);
  if (type > 1) return;
  stopIdx.set(g("stop_id"), stops.length);
  parentIds.push(g("parent_station"));
  stops.push({ id: g("stop_id"), name: g("stop_name"), lon: +(+g("stop_lon")).toFixed(6), lat: +(+g("stop_lat")).toFixed(6), station: type });
});
stops.forEach((s, i) => { const p = stopIdx.get(parentIds[i]); s.parent = p === undefined ? -1 : p; });

const services = [], serviceIdx = new Map();
function service(id) {
  if (!serviceIdx.has(id)) { serviceIdx.set(id, services.length); services.push({ days: 0, start: 0, end: 0, add: [], del: [] }); }
  return services[serviceIdx.get(id)];
}
const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
await each("calendar.txt", (g) => {
  const s = service(g("service_id"));
  s.days = DAYS.reduce((m, d, i) => m | (g(d) === "1" ? 1 << i : 0), 0);
  s.start = +g("start_date"); s.end = +g("end_date");
}, true);
await each("calendar_dates.txt", (g) => {
  const s = service(g("service_id"));
  (g("exception_type") === "1" ? s.add : s.del).push(+g("date"));
}, true);

const trips = new Map();
await each("trips.txt", (g) => {
  const line = lineIdx.get(g("route_id"));
  if (line === undefined) return;
  service(g("service_id"));
  trips.set(g("trip_id"), { line, service: serviceIdx.get(g("service_id")), head: g("trip_headsign"), shape: g("shape_id"), st: [] });
});

const sec = (t) => { const [h, m, s] = t.split(":"); return +h * 3600 + +m * 60 + +s; };
await each("stop_times.txt", (g) => {
  const trip = trips.get(g("trip_id"));
  const stop = stopIdx.get(g("stop_id"));
  // heure de DÉPART (celle des tableaux d'affichage) ; l'arrivée sert au terminus
  const dep = g("departure_time") || g("arrival_time"), arr = g("arrival_time") || dep;
  if (trip && stop !== undefined) trip.st.push(+g("stop_sequence"), stop, dep ? sec(dep) : NaN, arr ? sec(arr) : NaN);
});

const shapes = new Map();
await each("shapes.txt", (g) => {
  let a = shapes.get(g("shape_id"));
  if (!a) shapes.set(g("shape_id"), (a = []));
  a.push([+g("shape_pt_sequence"), +(+g("shape_pt_lon")).toFixed(5), +(+g("shape_pt_lat")).toFixed(5)]);
}, true);

const freq = new Map();
await each("frequencies.txt", (g) => {
  const list = freq.get(g("trip_id")) ?? freq.set(g("trip_id"), []).get(g("trip_id"));
  list.push([sec(g("start_time")), sec(g("end_time")), +g("headway_secs")]);
}, true);
console.log("Construction des parcours…");
const patterns = [], patternIdx = new Map(), profiles = [], profileIdx = new Map(), flat = [];
for (const [tripId, trip] of trips) {
  const rows = [];
  for (let i = 0; i < trip.st.length; i += 4) rows.push([trip.st[i], trip.st[i + 1], trip.st[i + 2], trip.st[i + 3]]);
  trip.st = null;
  if (rows.length < 2) continue;
  rows.sort((a, b) => a[0] - b[0]);
  // sans heure au début ou à la fin, la course ne peut pas être calée
  while (rows.length && Number.isNaN(rows[0][2])) rows.shift();
  while (rows.length && Number.isNaN(rows.at(-1)[2])) rows.pop();
  if (rows.length < 2) continue;
  rows.at(-1)[2] = rows.at(-1)[3];
  const ids = rows.map((r) => r[1]);
  const key = trip.line + "|" + ids.join(",");
  let p = patternIdx.get(key);
  if (p === undefined) {
    const pts = ids.map((i) => [stops[i].lon, stops[i].lat]);
    let shape = shapes.get(trip.shape)?.sort((a, b) => a[0] - b[0]).map((x) => [x[1], x[2]]);
    shape = shape && shape.length > 1 ? simplify(shape) : null;
    let dist = shape && projectStops(shape, pts);
    if (!dist) { // pas de tracé exploitable : segments droits entre arrêts
      shape = pts; dist = [0];
      for (let i = 1; i < pts.length; i++) dist.push(Math.round(dist[i - 1] + meters(pts[i - 1], pts[i])));
    }
    p = patterns.length; patternIdx.set(key, p);
    patterns.push({ line: trip.line, head: trip.head || stops[ids.at(-1)].name, stops: ids, shape, dist });
  }
  const start = rows[0][2];
  const offs = rows.map((r) => r[2] - start);
  const d = patterns[p].dist;
  // arrêts sans heure dans le fichier (autorisé par le GTFS) : répartis selon la distance, jamais supprimés
  for (let i = 1; i < offs.length; i++) {
    if (!Number.isNaN(offs[i])) continue;
    let j = i; while (Number.isNaN(offs[j])) j++;
    const a = i - 1, span = d[j] - d[a];
    for (let k = i; k < j; k++) offs[k] = offs[a] + Math.round((offs[j] - offs[a]) * (span ? (d[k] - d[a]) / span : (k - a) / (j - a)));
    i = j;
  }
  // Les horaires sont souvent arrondis à la minute : on répartit les heures égales selon la distance,
  // sinon les véhicules sautent d'un arrêt à l'autre puis restent immobiles.
  for (let i = 0; i < offs.length - 1; ) {
    let j = i + 1;
    while (j < offs.length && offs[j] === offs[i]) j++;
    const next = j < offs.length ? offs[j] : offs[i] + 60;
    const span = (j < offs.length ? d[j] : d[j - 1]) - d[i];
    for (let k = i + 1; k < j; k++) offs[k] = offs[i] + Math.min(59, Math.round(span ? ((next - offs[i]) * (d[k] - d[i])) / span : 0)); // reste dans la minute officielle
    i = j;
  }
  const ok = offs.join(",");
  let f = profileIdx.get(ok);
  if (f === undefined) { f = profiles.length; profileIdx.set(ok, f); profiles.push(offs); }
  const runs = freq.get(tripId);
  if (!runs) flat.push(p, trip.service, start, f);
  else for (const [from, to, every] of runs) for (let t = from; every > 0 && t < to; t += every) flat.push(p, trip.service, t, f);
}

const transfers = [];
await each("transfers.txt", (g) => {
  const a = stopIdx.get(g("from_stop_id")), b = stopIdx.get(g("to_stop_id"));
  if (a !== undefined && b !== undefined && a !== b) transfers.push([a, b, +g("min_transfer_time") || 120]);
}, true);

// Écriture en flux : le fichier complet dépasse la taille confortable d'une seule chaîne.
const out = fs.createWriteStream(path.join(OUT, "network.json"));
const write = async (s) => { if (!out.write(s)) await new Promise((r) => out.once("drain", r)); };
const meta = { demo: false, generatedAt: new Date().toISOString(), source: CITY.credit, tz: CITY.tz, city: CITY.id };
await write(`{"meta":${JSON.stringify(meta)}`);
for (const [name, arr] of Object.entries({ lines, stops, services, patterns, profiles, trips: flat, transfers })) {
  await write(`,"${name}":[`);
  for (let i = 0; i < arr.length; i++) await write((i ? "," : "") + JSON.stringify(arr[i]));
  await write("]");
}
await write("}"); out.end();
await new Promise((r) => out.on("finish", r));
zip.close();
console.log(`Terminé : ${lines.length} lignes, ${stops.length} arrêts, ${patterns.length} parcours, ${flat.length / 4} courses.`);
