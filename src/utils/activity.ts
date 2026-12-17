import { getDistance } from "./geo.js";

type Point = {
  latitude: number;
  longitude: number;
  recordedAt: Date;
};

export function calculateActivity(points: Point[]) {
  if (points.length < 2)
    return {
      flagged: true,
      durationS: 0,
      distanceM: 0,
      maxSpeedMps: 0,
      averageSpeedMps: 0,
    };
  let flagged = false;
  let distanceM = 0;
  let maxSpeedMps = 0;

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;

    const distance = getDistance(
      a.latitude,
      a.longitude,
      b.latitude,
      b.longitude,
    );

    const seconds = (b.recordedAt.getTime() - a.recordedAt.getTime()) / 1000;

    if (seconds <= 0 || seconds > 60 || distance / seconds > 25) {
      flagged = true;
      continue;
    }
    if (distance < 2) continue;

    distanceM += distance;
    maxSpeedMps = Math.max(maxSpeedMps, distance / seconds);
  }

  const duration =
    (points.at(-1)!.recordedAt.getTime() - points[0]!.recordedAt.getTime()) /
    1000;

  return {
    flagged,
    durationS: duration,
    distanceM,
    maxSpeedMps,
    averageSpeedMps: duration > 0 ? distanceM / duration : 0,
  };
}
