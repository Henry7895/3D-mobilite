import test from "node:test";
import assert from "node:assert/strict";
import { isNight } from "../lib/client/sun";
test("nuit/jour à Paris", () => {
  assert.equal(isNight(48.85, 2.35, Date.UTC(2026, 11, 16, 12, 0)), false); // midi
  assert.equal(isNight(48.85, 2.35, Date.UTC(2026, 11, 16, 20, 0)), true); // 21 h
  assert.equal(isNight(48.85, 2.35, Date.UTC(2026, 11, 16, 3, 0)), true); // 4 h
  assert.equal(isNight(48.85, 2.35, Date.UTC(2026, 5, 21, 19, 0)), false); // 21 h en juin : encore jour
  assert.equal(isNight(42.36, -71.06, Date.UTC(2026, 11, 16, 14, 0)), false); // Boston 9 h
});
