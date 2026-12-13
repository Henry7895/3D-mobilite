import { test, before } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { buildStore, type Store } from "../lib/server/store";
import { place, parseJourneys, stopFromRef } from "../lib/server/realtime";
import { parseBulk } from "../lib/server/traffic";
import { plan } from "../lib/server/router";

let s: Store;
before(() => { execFileSync("node", ["scripts/demo-data.mjs"]); s = buildStore(JSON.parse(fs.readFileSync("data/demo/network.json", "utf8"))); });

// Charge utile de la FORME SIRI Lite attendue, construite sur le réseau de démonstration
function siri(expectedSec: number, now: number) {
  const p = s.patterns[0], line = s.lines[p.line];
  s.lineById.set("IDFM:C00001", p.line);
  p.stops.slice(0, 5).forEach((stop, i) => s.stopByCode.set(`Q:${100 + i}`, stop));
  const call = (i: number, t: number) => ({ StopPointRef: { value: `STIF:StopPoint:Q:${100 + i}:` }, ExpectedArrivalTime: new Date(t).toISOString(), AimedArrivalTime: new Date(t - 120_000).toISOString() });
  return { line, json: { Siri: { ServiceDelivery: { EstimatedTimetableDelivery: [{ EstimatedJourneyVersionFrame: [{ EstimatedVehicleJourney: [{
    LineRef: { value: "STIF:Line::C00001:" }, DatedVehicleJourneyRef: { value: "X1" }, DestinationName: [{ value: "Terminus" }],
    EstimatedCalls: { EstimatedCall: [call(3, now + expectedSec * 1000), call(4, now + (expectedSec + 90) * 1000)] },
  }] }] }] } } } };
}

test("un passage temps réel est placé entre l'arrêt précédent et le prochain", () => {
  const now = Date.now(), { json } = siri(30, now);
  const v = place(s, parseJourneys(json)[0], now, now)!;
  const d = s.patterns[v.pattern].dist;
  assert.equal(v.src, "rt");
  assert.equal(v.delay, 120);
  assert.ok(v.k[1] > d[2] && v.k[1] < d[3], "entre l'arrêt 2 et l'arrêt 3");
});
test("un véhicule trop loin pour être situé n'est pas affiché", () => {
  const now = Date.now(), { json } = siri(3600, now);
  assert.equal(place(s, parseJourneys(json)[0], now, now), null);
});
test("référence d'arrêt inconnue ignorée", () => assert.equal(stopFromRef(s, "STIF:StopPoint:Q:999999:"), undefined));
test("info trafic : lignes rattachées et alertes expirées écartées", () => {
  const out = parseBulk({
    lines: [{ id: "line:IDFM:C1", impactedObjects: [{ type: "stop_point", name: "Gare X", disruptionIds: ["a", "b"] }] }],
    disruptions: [
      { id: "a", title: "T", message: "<p>Bonjour</p>", severity: "BLOQUANTE", cause: "TRAVAUX", applicationPeriods: [{ begin: "20000101T000000", end: "20990101T000000" }] },
      { id: "b", applicationPeriods: [{ begin: "20000101T000000", end: "20000102T000000" }] },
    ],
  });
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].lineIds, ["IDFM:C1"]);
  assert.equal(out[0].message, "Bonjour");
  assert.equal(out[0].severity, "bloquant");
});
test("itinéraire entre deux arrêts d'une même ligne", () => {
  const p = s.patterns[0], a = s.stops[p.stops[1]], b = s.stops[p.stops[6]];
  const when = Date.now() + 60_000;
  const [best] = plan(s, [a.lon, a.lat], [b.lon, b.lat], when, false);
  assert.ok(best && best.arrival > best.departure && best.departure >= when - 1000);
  const target = Date.now() + 7_200_000;
  const late = plan(s, [a.lon, a.lat], [b.lon, b.lat], target, true);
  assert.ok(late.length && late.every((i) => i.arrival <= target));
});
test("un véhicule s'arrête en station avant de repartir", async () => {
  const { scheduledVehicles } = await import("../lib/server/schedule");
  const stopped = scheduledVehicles(s, Date.now(), () => true).flatMap((v) => v.k.filter((_, i) => i % 2 === 1 && v.k[i] === v.k[i + 2]));
  assert.ok(stopped.length > 0);
});
