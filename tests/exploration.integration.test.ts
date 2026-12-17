import { afterAll, describe, expect, it } from "bun:test";
import { prisma } from "../src/config/prisma.js";
import { getCell, getCellArea } from "../src/utils/h3.js";
import { requestApp } from "./helpers/http.js";

describe("exploration routes integration (POST /api/exploration/sync)", () => {
  const createdUserIds: string[] = [];
  const suffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const email = `Explore_${suffix}@example.com`;
  const username = `exp_${suffix}`.slice(0, 24);
  const password = "Password123!";
  const displayName = "Explorer";
  let userId = "";
  let accessToken = "";

  async function ensureAuth() {
    if (accessToken) return { userId, accessToken };

    const reg = await requestApp<{ user: { id: string } }>(
      "POST",
      "/api/auth/register",
      { json: { email, username, password, displayName } }
    );
    expect(reg.status).toBe(201);
    userId = reg.body.user.id;
    createdUserIds.push(userId);

    const login = await requestApp<{ accessToken: string }>(
      "POST",
      "/api/auth/login",
      { json: { email, password } }
    );
    expect(login.status).toBe(200);
    accessToken = login.body.accessToken;
    return { userId, accessToken };
  }

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  });

  it("returns 401 when calling POST /api/exploration/sync without auth", async () => {
    const res = await requestApp<{ message: string }>(
      "POST",
      "/api/exploration/sync",
      {
        json: {
          points: [{ latitude: 20.2961, longitude: 85.8245, accuracy: 10 }],
        },
      }
    );

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ message: "unauthorized" });
  });

  it("returns 400 on invalid exploration payloads", async () => {
    const auth = await ensureAuth();
    const headers = { authorization: `Bearer ${auth.accessToken}` };

    const emptyPoints = await requestApp<{ message: string }>(
      "POST",
      "/api/exploration/sync",
      { headers, json: { points: [] } }
    );
    expect(emptyPoints.status).toBe(400);
    expect(emptyPoints.body.message).toBe("Validation failed");

    const badAccuracy = await requestApp<{ message: string }>(
      "POST",
      "/api/exploration/sync",
      {
        headers,
        json: {
          points: [{ latitude: 20.2961, longitude: 85.8245, accuracy: 35 }],
        },
      }
    );
    expect(badAccuracy.status).toBe(400);
    expect(badAccuracy.body.message).toBe("Validation failed");

    const badCoords = await requestApp<{ message: string }>(
      "POST",
      "/api/exploration/sync",
      {
        headers,
        json: {
          points: [{ latitude: 95, longitude: 85.8245, accuracy: 5 }],
        },
      }
    );
    expect(badCoords.status).toBe(400);
    expect(badCoords.body.message).toBe("Validation failed");
  });

  it("unlocks unique H3 cells, updates user_stats, and skips duplicate cells on subsequent syncs", async () => {
    const auth = await ensureAuth();
    const headers = { authorization: `Bearer ${auth.accessToken}` };

    const p1 = { latitude: 20.2961, longitude: 85.8245, accuracy: 8 };
    const p1DuplicateSameCell = {
      latitude: 20.296101,
      longitude: 85.824501,
      accuracy: 12,
    };
    const p2DifferentCell = {
      latitude: 20.305,
      longitude: 85.835,
      accuracy: 10,
    };

    const expectedCell1 = getCell(p1.latitude, p1.longitude);
    const expectedCell2 = getCell(
      p2DifferentCell.latitude,
      p2DifferentCell.longitude
    );
    expect(getCell(p1DuplicateSameCell.latitude, p1DuplicateSameCell.longitude)).toBe(
      expectedCell1
    );
    expect(expectedCell1).not.toBe(expectedCell2);

    // First sync: 2 points in same cell -> 1 cell unlocked
    const firstSync = await requestApp<{
      newCells: string[];
      unlockedCount: number;
      newAreaM2: number;
    }>("POST", "/api/exploration/sync", {
      headers,
      json: { points: [p1, p1DuplicateSameCell] },
    });

    expect(firstSync.status).toBe(200);
    expect(firstSync.body.newCells).toEqual([expectedCell1]);
    expect(firstSync.body.unlockedCount).toBe(1);
    expect(firstSync.body.newAreaM2).toBeCloseTo(getCellArea(expectedCell1), 6);

    // Second sync: 1 already-unlocked point + 1 new point -> only 1 new cell unlocked
    const secondSync = await requestApp<{
      newCells: string[];
      unlockedCount: number;
      newAreaM2: number;
    }>("POST", "/api/exploration/sync", {
      headers,
      json: { points: [p1, p2DifferentCell] },
    });

    expect(secondSync.status).toBe(200);
    expect(secondSync.body.newCells).toEqual([expectedCell2]);
    expect(secondSync.body.unlockedCount).toBe(1);
    expect(secondSync.body.newAreaM2).toBeCloseTo(getCellArea(expectedCell2), 6);

    // Third sync: all points already unlocked -> 0 new cells
    const thirdSync = await requestApp<{
      newCells: string[];
      unlockedCount: number;
      newAreaM2: number;
    }>("POST", "/api/exploration/sync", {
      headers,
      json: { points: [p1, p2DifferentCell] },
    });

    expect(thirdSync.status).toBe(200);
    expect(thirdSync.body).toEqual({
      newCells: [],
      unlockedCount: 0,
      newAreaM2: 0,
    });

    const dbCells = await prisma.userCell.findMany({
      where: { userId: auth.userId },
    });
    expect(dbCells.length).toBe(2);

    const meRes = await requestApp<{
      stats: { totalCells: number; areaUnlockedM2: number } | null;
    }>("GET", "/api/users/me", { headers });
    expect(meRes.status).toBe(200);
    expect(meRes.body.stats?.totalCells).toBe(2);
    expect(meRes.body.stats?.areaUnlockedM2).toBeCloseTo(
      getCellArea(expectedCell1) + getCellArea(expectedCell2),
      6
    );
  });
});
