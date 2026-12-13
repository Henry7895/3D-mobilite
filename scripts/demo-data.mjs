// Réseau ENTIÈREMENT FICTIF, au format GTFS, pour essayer l'application sans données réelles.
// Les noms sont volontairement artificiels pour ne pas être confondus avec le réseau francilien.
import fs from "node:fs";
import { execFileSync } from "node:child_process";

const dir = "data/demo"; const src = `${dir}/gtfs`;
fs.mkdirSync(src, { recursive: true });
const C = [2.3488, 48.8566];
const defs = [
  { id: "D-M", name: "DM", type: 1, color: "7c3aed", angle: 15, len: 7000, n: 14, every: 180 },
  { id: "D-R", name: "A", type: 2, color: "e11d48", angle: 100, len: 30000, n: 17, every: 420 },
  { id: "D-X", name: "DX", type: 2, color: "0891b2", angle: 160, len: 26000, n: 12, every: 600 },
  { id: "D-T", name: "T99", type: 0, color: "16a34a", angle: 60, len: 6000, n: 13, every: 300 },
  { id: "D-B1", name: "D01", type: 3, color: "f59e0b", angle: 130, len: 4500, n: 14, every: 240 },
  { id: "D-B2", name: "D02", type: 3, color: "2563eb", angle: 45, len: 5000, n: 15, every: 270 },
  { id: "D-B3", name: "D03", type: 3, color: "db2777", angle: 175, len: 8000, n: 18, every: 360 },
];
const t = (s) => [s / 3600, (s / 60) % 60, s % 60].map((x) => String(Math.floor(x)).padStart(2, "0")).join(":");
const files = {
  agency: ["agency_id,agency_name", "demo,DÉMONSTRATION (fictif)"],
  routes: ["route_id,agency_id,route_short_name,route_long_name,route_type,route_color,route_text_color"],
  stops: ["stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station"],
  calendar: ["service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date", "all,1,1,1,1,1,1,1,20200101,20991231"],
  trips: ["route_id,service_id,trip_id,trip_headsign,shape_id"],
  stop_times: ["trip_id,arrival_time,stop_id,stop_sequence"],
  shapes: ["shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence"],
};
for (const d of defs) {
  files.routes.push(`${d.id},demo,${d.name},Ligne fictive ${d.name},${d.type},${d.color},ffffff`);
  const a = (d.angle * Math.PI) / 180;
  const at = (f) => { // tracé sinueux centré sur Paris
    const u = (f - 0.5) * 2 * d.len, v = Math.sin(f * Math.PI * 3) * d.len * 0.09 + (d.angle % 7) * 120 - 300;
    return [C[0] + (u * Math.cos(a) - v * Math.sin(a)) / 73300, C[1] + (u * Math.sin(a) + v * Math.cos(a)) / 110540];
  };
  const pts = Array.from({ length: 121 }, (_, i) => at(i / 120));
  for (let i = 0; i < d.n; i++) {
    const p = at(i / (d.n - 1));
    files.stops.push(`${d.id}-${i},Arrêt démo ${d.name}-${i + 1},${p[1].toFixed(6)},${p[0].toFixed(6)},0,`);
  }
  const hop = Math.round(((2 * d.len) / (d.n - 1)) / (d.type === 3 ? 5 : d.type === 2 ? 15 : 8));
  for (const dirn of [0, 1]) {
    const shape = `${d.id}-${dirn}`;
    (dirn ? [...pts].reverse() : pts).forEach((p, i) => files.shapes.push(`${shape},${p[1].toFixed(6)},${p[0].toFixed(6)},${i}`));
    const order = Array.from({ length: d.n }, (_, i) => (dirn ? d.n - 1 - i : i));
    for (let s = 0, k = 0; s < 27 * 3600; s += d.every, k++) {
      const trip = `${shape}-${k}`;
      files.trips.push(`${d.id},all,${trip},Arrêt démo ${d.name}-${order.at(-1) + 1},${shape}`);
      order.forEach((idx, seq) => files.stop_times.push(`${trip},${t(s + seq * hop)},${d.id}-${idx},${seq}`));
    }
  }
}
for (const [n, rows] of Object.entries(files)) fs.writeFileSync(`${src}/${n}.txt`, rows.join("\n"));

// Zip sans compression, sans dépendance externe
const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b) => { let c = ~0 >>> 0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
const parts = [], central = []; let off = 0;
for (const n of Object.keys(files)) {
  const name = Buffer.from(`${n}.txt`), data = fs.readFileSync(`${src}/${n}.txt`);
  const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20, 4);
  h.writeUInt32LE(crc(data), 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(name.length, 26);
  const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6);
  c.writeUInt32LE(crc(data), 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(off, 42);
  parts.push(h, name, data); central.push(c, name); off += 30 + name.length + data.length;
}
const cd = Buffer.concat(central), end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10);
end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
fs.writeFileSync(`${dir}/demo.zip`, Buffer.concat([...parts, cd, end]));
execFileSync(process.execPath, ["scripts/prepare-data.mjs", `${dir}/demo.zip`], { stdio: "inherit", env: { ...process.env, OUT_DIR: dir } });
const net = JSON.parse(fs.readFileSync(`${dir}/network.json`, "utf8"));
net.meta = { demo: true, generatedAt: new Date().toISOString(), source: "DONNÉES FICTIVES de démonstration" };
fs.writeFileSync(`${dir}/network.json`, JSON.stringify(net));
