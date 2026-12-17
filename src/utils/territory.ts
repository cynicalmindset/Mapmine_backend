import { z } from "zod";
const threshold = (name: string, fallback: number) =>
  z.coerce
    .number()
    .positive()
    .parse(process.env["LOOP_" + name] ?? fallback);
const minPoints = threshold("POINTS", 10),
  minDistance = threshold("DISTANCE", 100),
  maxGap = threshold("CLOSURE", 20),
  minTime = threshold("SECONDS", 30),
  minArea = threshold("MIN_AREA", 500),
  maxArea = threshold("MAX_AREA", 500000);
import { area, kinks, polygon } from "@turf/turf";
import { getDistance } from "./geo.js";

type Point = {
  latitude: number;
  longitude: number;
  recordedAt: Date;
};

export function detectClosedLoop(points: Point[], distanceM: number) {
  if (points.length < minPoints || distanceM < minDistance) return false;

  const first = points[0]!;
  const last = points.at(-1)!;

  const gap = getDistance(
    first.latitude,
    first.longitude,
    last.latitude,
    last.longitude,
  );

  const duration =
    (last.recordedAt.getTime() - first.recordedAt.getTime()) / 1000;

  return gap <= maxGap && duration >= minTime;
}

export function generateTerritory(points: Point[]) {
  if (points.length < minPoints) return null;

  const coordinates = points.map((p) => [p.longitude, p.latitude]);

  const first = coordinates[0]!;
  const last = coordinates.at(-1)!;
  if (first[0] !== last[0] || first[1] !== last[1]) {
    coordinates.push([...first]);
  }

  const boundary = polygon([coordinates]);
  const areaM2 = area(boundary);

  if (kinks(boundary).features.length > 0) return null;

  if (areaM2 < minArea || areaM2 > maxArea) return null;

  return {
    boundary: boundary.geometry,
    areaM2,
  };
}
