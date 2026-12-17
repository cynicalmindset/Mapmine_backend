import { test, expect } from "bun:test";
import { calculateActivity } from "../src/utils/activity.js";
import { eligible } from "../src/modules/rewards.js";
import { beats } from "../src/modules/game.js";
import { getDistance } from "../src/utils/geo.js";
test("ties retain incumbent, badges use thresholds", () => {
  expect(beats(60, 60)).toBeFalse();
  expect(beats(59, 60)).toBeTrue();
  expect(eligible(1000, 10000, 5, 1)).toHaveLength(5);
});
test("reject jumps, noise, reversed time and gaps", () => {
  expect(getDistance(0, 0, 1, 0)).toBeCloseTo(111194.93, 1);
  for (const ms of [10, -1, 61000]) {
    const stats = calculateActivity([
      { latitude: 0, longitude: 0, recordedAt: new Date(0) },
      { latitude: 0.001, longitude: 0, recordedAt: new Date(ms) },
    ]);
    expect(stats.flagged).toBe(true);
    expect(stats.distanceM).toBe(0);
  }
});
