import { afterAll, describe, expect, it } from "bun:test";
import { prisma } from "../src/config/prisma.js";
import { calculateActivity } from "../src/utils/activity.js";
import { getDistance } from "../src/utils/geo.js";
import { detectClosedLoop, generateTerritory } from "../src/utils/territory.js";
import { requestApp } from "./helpers/http.js";

describe("activities routes integration", () => {
  const createdUserIds: string[] = [];
  const suffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  async function registerAndLogin(tag: string) {
    const email = `Act_${tag}_${suffix}@example.com`;
    const username = `act_${tag}_${suffix}`.slice(0, 24);
    const password = "Password123!";
    const displayName = `Runner ${tag}`;

    const reg = await requestApp<{ user: { id: string } }>(
      "POST",
      "/api/auth/register",
      { json: { email, username, password, displayName } },
    );
    expect(reg.status).toBe(201);
    createdUserIds.push(reg.body.user.id);

    const login = await requestApp<{ accessToken: string }>(
      "POST",
      "/api/auth/login",
      { json: { email, password } },
    );
    expect(login.status).toBe(200);
    return {
      userId: reg.body.user.id,
      headers: { authorization: `Bearer ${login.body.accessToken}` },
    };
  }

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  });

  it("calculates distance, maxSpeedMps, and averageSpeedMps in calculateActivity", () => {
    const t0 = new Date("2026-01-01T00:00:00.000Z");
    const t1 = new Date("2026-01-01T00:00:10.000Z");
    const t2 = new Date("2026-01-01T00:00:30.000Z");

    const d01 = getDistance(20.0, 85.0, 20.001, 85.0);
    const d12 = getDistance(20.001, 85.0, 20.0015, 85.0);

    const result = calculateActivity([
      { latitude: 20.0, longitude: 85.0, recordedAt: t0 },
      { latitude: 20.001, longitude: 85.0, recordedAt: t1 },
      { latitude: 20.0015, longitude: 85.0, recordedAt: t2 },
    ]);

    expect(result.distanceM).toBeCloseTo(d01 + d12, 6);
    expect(result.maxSpeedMps).toBeCloseTo(d01 / 10, 6);
    expect(result.averageSpeedMps).toBeCloseTo((d01 + d12) / 30, 6);
  });

  it("requires authentication on start, sync, and finish endpoints", async () => {
    const start = await requestApp("POST", "/api/activities/start");
    expect(start.status).toBe(401);

    const sync = await requestApp("POST", "/api/activities/some-id/sync", {
      json: {
        points: [
          {
            latitude: 20.0,
            longitude: 85.0,
            accuracy: 5,
            recordedAt: new Date().toISOString(),
          },
        ],
      },
    });
    expect(sync.status).toBe(401);

    const finish = await requestApp("POST", "/api/activities/some-id/finish");
    expect(finish.status).toBe(401);
  });

  it("runs full activity lifecycle, enforces validations/ownership, and updates user_stats distance and max speed", async () => {
    const userA = await registerAndLogin("a");
    const userB = await registerAndLogin("b");

    // 1. Start activity
    const startRes = await requestApp<{
      id: string;
      userId: string;
      status: string;
      startedAt: string;
    }>("POST", "/api/activities/start", { headers: userA.headers });
    expect(startRes.status).toBe(201);
    expect(startRes.body.userId).toBe(userA.userId);
    expect(startRes.body.status).toBe("ACTIVE");
    const activityId = startRes.body.id;

    // 2. Starting a second active activity conflicts (409)
    const dupStart = await requestApp<{ message: string }>(
      "POST",
      "/api/activities/start",
      { headers: userA.headers },
    );
    expect(dupStart.status).toBe(409);
    expect(dupStart.body).toEqual({ message: "Activity already active" });

    // 3. Finishing with < 2 points fails (400)
    const insufficient = await requestApp<{ message: string }>(
      "POST",
      `/api/activities/${activityId}/finish`,
      { headers: userA.headers },
    );
    expect(insufficient.status).toBe(400);
    expect(insufficient.body).toEqual({ message: "Insufficient GPS points" });

    // 4. Other user cannot sync or finish userA's activity (404)
    const otherSync = await requestApp<{ message: string }>(
      "POST",
      `/api/activities/${activityId}/sync`,
      {
        headers: userB.headers,
        json: {
          points: [
            {
              latitude: 20.0,
              longitude: 85.0,
              accuracy: 5,
              recordedAt: new Date().toISOString(),
            },
          ],
        },
      },
    );
    expect(otherSync.status).toBe(404);

    // 5. Validation errors on sync
    const badSync = await requestApp<{ message: string }>(
      "POST",
      `/api/activities/${activityId}/sync`,
      {
        headers: userA.headers,
        json: { points: [] },
      },
    );
    expect(badSync.status).toBe(400);
    expect(badSync.body.message).toBe("Validation failed");

    // 6. Sync 2 valid points + 1 duplicate timestamp
    const startedMs = Date.now() - 25000;
    await prisma.activity.update({
      where: { id: activityId },
      data: { startedAt: new Date(startedMs) },
    });
    // Keep timestamps strictly between activity.startedAt and now:
    // 20 seconds between fixes
    const safeP1 = {
      latitude: 20.2961,
      longitude: 85.8245,
      accuracy: 5,
      recordedAt: new Date(startedMs + 1).toISOString(),
    };
    const safeP2 = {
      latitude: 20.2971,
      longitude: 85.8245,
      accuracy: 6,
      recordedAt: new Date(startedMs + 20001).toISOString(),
    };

    const syncRes = await requestApp<{ count: number }>(
      "POST",
      `/api/activities/${activityId}/sync`,
      {
        headers: userA.headers,
        json: { points: [safeP1, safeP2, safeP1] },
      },
    );
    expect(syncRes.status).toBe(200);
    expect(syncRes.body.count).toBe(2);

    // 7. Finish activity
    const finishRes = await requestApp<{
      distanceM: number;
      maxSpeedMps: number;
      averageSpeedMps: number;
      isClosedLoop: boolean;
      territoryEligible: boolean;
      territory: null | { boundary: unknown; areaM2: number };
    }>("POST", `/api/activities/${activityId}/finish`, {
      headers: userA.headers,
    });
    expect(finishRes.status).toBe(200);
    expect(finishRes.body.isClosedLoop).toBe(false);
    expect(finishRes.body.territoryEligible).toBe(false);
    expect(finishRes.body.territory).toBeNull();
    const expectedDist = getDistance(
      safeP1.latitude,
      safeP1.longitude,
      safeP2.latitude,
      safeP2.longitude,
    );
    expect(finishRes.body.distanceM).toBeCloseTo(expectedDist, 6);
    expect(finishRes.body.maxSpeedMps).toBeCloseTo(expectedDist / 20, 2);
    expect(finishRes.body.averageSpeedMps).toBeCloseTo(expectedDist / 20, 2);

    const dbActivity = await prisma.activity.findUnique({
      where: { id: activityId },
    });
    expect(dbActivity?.status).toBe("COMPLETED");
    expect(dbActivity?.isClosedLoop).toBe(false);
    expect(dbActivity?.boundary).toBeNull();
    expect(dbActivity?.enclosedAreaM2).toBe(0);
    expect(dbActivity?.endedAt).not.toBeNull();

    const statsAfterFirst = await prisma.user_stats.findUnique({
      where: { userId: userA.userId },
    });
    expect(statsAfterFirst?.distance).toBeCloseTo(expectedDist, 6);
    expect(statsAfterFirst?.speed).toBeCloseTo(finishRes.body.maxSpeedMps, 6);

    // 8. Completion is idempotent
    const finishAgain = await requestApp<typeof finishRes.body>(
      "POST",
      `/api/activities/${activityId}/finish`,
      { headers: userA.headers },
    );
    expect(finishAgain.status).toBe(200);
    expect(finishAgain.body).toEqual(finishRes.body);

    // 9. Start a second slower activity -> distance increments, max speed stays at higher value
    const start2 = await requestApp<{ id: string; startedAt: string }>(
      "POST",
      "/api/activities/start",
      { headers: userA.headers },
    );
    expect(start2.status).toBe(201);

    const s2Ms = new Date(start2.body.startedAt).getTime();
    // Same coordinates -> 0 distance, 0 speed
    await requestApp("POST", `/api/activities/${start2.body.id}/sync`, {
      headers: userA.headers,
      json: {
        points: [
          {
            latitude: 20.2961,
            longitude: 85.8245,
            accuracy: 5,
            recordedAt: new Date(s2Ms + 1).toISOString(),
          },
          {
            latitude: 20.2961,
            longitude: 85.8245,
            accuracy: 5,
            recordedAt: new Date(s2Ms + 2).toISOString(),
          },
        ],
      },
    });

    const finish2 = await requestApp<{
      distanceM: number;
      maxSpeedMps: number;
    }>("POST", `/api/activities/${start2.body.id}/finish`, {
      headers: userA.headers,
    });
    expect(finish2.status).toBe(200);
    expect(finish2.body.distanceM).toBe(0);
    expect(finish2.body.maxSpeedMps).toBe(0);

    const statsAfterSecond = await prisma.user_stats.findUnique({
      where: { userId: userA.userId },
    });
    expect(statsAfterSecond?.distance).toBeCloseTo(expectedDist, 6);
    expect(statsAfterSecond?.speed).toBeCloseTo(finishRes.body.maxSpeedMps, 6);

    // 10. Invalid timestamps before startedAt -> 400
    const start3 = await requestApp<{ id: string; startedAt: string }>(
      "POST",
      "/api/activities/start",
      { headers: userA.headers },
    );
    expect(start3.status).toBe(201);
    const s3Ms = new Date(start3.body.startedAt).getTime();
    const invalidSync = await requestApp(
      "POST",
      `/api/activities/${start3.body.id}/sync`,
      {
        headers: userA.headers,
        json: {
          points: [
            {
              latitude: 20.0,
              longitude: 85.0,
              accuracy: 5,
              recordedAt: new Date(s3Ms - 5000).toISOString(),
            },
            {
              latitude: 20.001,
              longitude: 85.0,
              accuracy: 5,
              recordedAt: new Date(s3Ms + 1).toISOString(),
            },
          ],
        },
      },
    );
    const invalidTsRes = await requestApp<{ message: string }>(
      "POST",
      `/api/activities/${start3.body.id}/finish`,
      { headers: userA.headers },
    );
    expect(invalidTsRes.status).toBe(400);
    expect(invalidSync.status).toBe(400);
    expect(invalidSync.body).toEqual({ message: "Invalid GPS timestamps" });
    expect(invalidTsRes.body).toEqual({ message: "Insufficient GPS points" });
  });

  it("detects and persists isClosedLoop when finishing a >=10 point, >=100m, >=30s closed loop", async () => {
    const user = await registerAndLogin("loop");
    const loopBaseMs = Date.now() - 45_000;

    // Build a 10-point rectangular loop (~111m per 0.001 deg lat -> >220m total, gap = 0m, duration = 36s)
    const loopCoords = [
      [20.0, 85.0],
      [20.0005, 85.0],
      [20.001, 85.0],
      [20.001, 85.0005],
      [20.001, 85.001],
      [20.0005, 85.001],
      [20.0, 85.001],
      [20.0, 85.0005],
      [20.0, 85.0001],
      [20.0, 85.0],
    ] as const;

    const unitPoints = loopCoords.map(([latitude, longitude], idx) => ({
      latitude,
      longitude,
      recordedAt: new Date(loopBaseMs + idx * 4_000),
    }));
    const unitStats = calculateActivity(unitPoints);
    expect(detectClosedLoop(unitPoints, unitStats.distanceM)).toBe(true);
    expect(detectClosedLoop(unitPoints.slice(0, 9), unitStats.distanceM)).toBe(
      false,
    );
    expect(detectClosedLoop(unitPoints, 99)).toBe(false);

    const loopActivity = await prisma.activity.create({
      data: {
        userId: user.userId,
        category: "CYCLE",
        startedAt: new Date(loopBaseMs - 1_000),
      },
    });

    const syncRes = await requestApp<{ count: number }>(
      "POST",
      `/api/activities/${loopActivity.id}/sync`,
      {
        headers: user.headers,
        json: {
          points: unitPoints.map((p) => ({
            latitude: p.latitude,
            longitude: p.longitude,
            accuracy: 5,
            recordedAt: p.recordedAt.toISOString(),
          })),
        },
      },
    );
    expect(syncRes.status).toBe(200);
    expect(syncRes.body.count).toBe(10);

    const finishRes = await requestApp<{
      distanceM: number;
      isClosedLoop: boolean;
      territoryEligible: boolean;
      territory: {
        boundary: { type: string; coordinates: number[][][] };
        areaM2: number;
      } | null;
    }>("POST", `/api/activities/${loopActivity.id}/finish`, {
      headers: user.headers,
    });
    expect(finishRes.status).toBe(200);
    expect(finishRes.body.distanceM).toBeGreaterThan(100);
    expect(finishRes.body.isClosedLoop).toBe(true);
    expect(finishRes.body.territoryEligible).toBe(true);
    expect(finishRes.body.territory?.boundary.type).toBe("Polygon");
    expect(finishRes.body.territory?.boundary.coordinates[0]?.length).toBe(10);
    expect(finishRes.body.territory?.areaM2).toBeGreaterThan(500);
    expect(finishRes.body.territory?.areaM2).toBeLessThan(500_000);

    const saved = await prisma.activity.findUnique({
      where: { id: loopActivity.id },
    });
    expect(saved?.isClosedLoop).toBe(true);
    expect(saved?.enclosedAreaM2).toBeCloseTo(
      finishRes.body.territory!.areaM2,
      6,
    );
    expect(saved?.boundary).toEqual(finishRes.body.territory!.boundary);
  });

  it("rejects self-intersecting, tiny (<500m2), oversized (>500000m2), and <10-point territories", async () => {
    const baseMs = Date.now() - 45_000;
    const makePts = (coords: ReadonlyArray<readonly [number, number]>) =>
      coords.map(([latitude, longitude], idx) => ({
        latitude,
        longitude,
        recordedAt: new Date(baseMs + idx * 4_000),
      }));

    // < 10 points
    expect(
      generateTerritory(
        makePts([
          [20.0, 85.0],
          [20.001, 85.0],
          [20.001, 85.001],
          [20.0, 85.0],
        ]),
      ),
    ).toBeNull();

    // Area < 500 m2 (~11m x 11m = ~120 m2)
    expect(
      generateTerritory(
        makePts([
          [20.0, 85.0],
          [20.00005, 85.0],
          [20.0001, 85.0],
          [20.0001, 85.00005],
          [20.0001, 85.0001],
          [20.00005, 85.0001],
          [20.0, 85.0001],
          [20.0, 85.00005],
          [20.0, 85.00002],
          [20.0, 85.0],
        ]),
      ),
    ).toBeNull();

    // Area > 500,000 m2 (~1.1km x 1.1km = ~1,150,000 m2)
    expect(
      generateTerritory(
        makePts([
          [20.0, 85.0],
          [20.005, 85.0],
          [20.01, 85.0],
          [20.01, 85.005],
          [20.01, 85.01],
          [20.005, 85.01],
          [20.0, 85.01],
          [20.0, 85.005],
          [20.0, 85.001],
          [20.0, 85.0],
        ]),
      ),
    ).toBeNull();

    // Self-intersecting figure-8 loop (closes back to start, >=10 points, >=100m, >=30s)
    const bowtiePoints = makePts([
      [20.0, 85.0],
      [20.0005, 85.0005],
      [20.001, 85.001],
      [20.001, 85.0005],
      [20.001, 85.0],
      [20.0005, 85.0005],
      [20.0, 85.001],
      [20.0, 85.0005],
      [20.0, 85.0002],
      [20.0, 85.0],
    ]);
    expect(generateTerritory(bowtiePoints)).toBeNull();

    const user = await registerAndLogin("kink");
    const kinkActivity = await prisma.activity.create({
      data: {
        userId: user.userId,
        startedAt: new Date(baseMs - 1_000),
      },
    });
    await requestApp("POST", `/api/activities/${kinkActivity.id}/sync`, {
      headers: user.headers,
      json: {
        points: bowtiePoints.map((p) => ({
          latitude: p.latitude,
          longitude: p.longitude,
          accuracy: 5,
          recordedAt: p.recordedAt.toISOString(),
        })),
      },
    });

    const finishKink = await requestApp<{
      isClosedLoop: boolean;
      territoryEligible: boolean;
      territory: unknown;
    }>("POST", `/api/activities/${kinkActivity.id}/finish`, {
      headers: user.headers,
    });
    expect(finishKink.status).toBe(200);
    expect(finishKink.body.isClosedLoop).toBe(true);
    expect(finishKink.body.territoryEligible).toBe(false);
    expect(finishKink.body.territory).toBeNull();

    const savedKink = await prisma.activity.findUnique({
      where: { id: kinkActivity.id },
    });
    expect(savedKink?.isClosedLoop).toBe(true);
    expect(savedKink?.boundary).toBeNull();
    expect(savedKink?.enclosedAreaM2).toBe(0);
  });
});
