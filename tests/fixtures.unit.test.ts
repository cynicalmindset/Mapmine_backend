import { test, expect } from "bun:test";
import { calculateActivity } from "../src/utils/activity.js";
import { generateTerritory, detectClosedLoop } from "../src/utils/territory.js";
import { activityPointsSchema } from "../src/modules/activities/activity.schema.js";
test("empty, straight, noisy, incomplete, out and back and duplicate tracks", () => {
  expect(calculateActivity([]).flagged).toBeTrue();
  const points = Array.from({ length: 20 }, (_, i) => ({
    latitude: 0,
    longitude: i / 10000,
    recordedAt: new Date(i * 5000),
  }));
  expect(
    detectClosedLoop(points, calculateActivity(points).distanceM),
  ).toBeFalse();
  const reverse = points.concat(points.slice(0, -1).reverse());
  expect(generateTerritory(reverse)).toBeNull();
  expect(
    calculateActivity([points[0]!, { ...points[1]!, longitude: 0.000001 }])
      .distanceM,
  ).toBe(0);
  const arc = points.map((p, i) => ({
    ...p,
    latitude: Math.sin((i / 20) * Math.PI) / 1000,
  }));
  expect(detectClosedLoop(arc, calculateActivity(arc).distanceM)).toBeFalse();
  expect(generateTerritory(Array(12).fill(points[0]))).toBeNull();
  for (const latitude of [91, -91, NaN])
    expect(
      activityPointsSchema.safeParse({
        points: [
          {
            latitude,
            longitude: 0,
            accuracy: 1,
            recordedAt: new Date().toISOString(),
          },
        ],
      }).success,
    ).toBeFalse();
});
