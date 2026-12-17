import { test, expect } from "bun:test";
import { player } from "./helpers/player.js";
import { prisma } from "../src/config/prisma.js";
test("incremental viewport, ordered timestamps and private leaderboard isolation", async () => {
  const a = await player();
  try {
    const points = [0, 1].map((i) => ({
      latitude: 12 + i,
      longitude: 4,
      accuracy: 5,
      recordedAt: new Date(Date.now() - 10000).toISOString(),
    }));
    await a.api("POST", "exploration/sync", { points });
    const older = new Date(Date.now() - 20000).toISOString();
    await a.api("POST", "exploration/sync", {
      points: [{ ...points[0], recordedAt: older }],
    });
    const page = await a.api(
      "GET",
      "exploration/cells?bbox=3,11,5,12.5&since=2020-01-01T00:00:00.000Z",
    );
    expect(page).toHaveLength(1);
    expect(page[0].firstVisitedAt).toBe(older);
    expect(page[0].visitCount).toBe(2);
    const first = await a.api("GET", "exploration/cells?limit=1");
    const next = await a.api(
      "GET",
      "exploration/cells?after=" + first[0].h3Index,
    );
    expect(next).toHaveLength(1);
    await prisma.activity.create({
      data: {
        userId: a.id,
        status: "COMPLETED",
        endedAt: new Date(),
        verification: "VERIFIED",
        distanceM: 20,
      },
    });
    await prisma.activity.create({
      data: {
        userId: a.id,
        status: "COMPLETED",
        endedAt: new Date(),
        verification: "FLAGGED",
        distanceM: 900,
      },
    });
    const scores = await a.api("GET", "leaderboards?period=week&category=RUN");
    expect(scores.find((row: any) => row.mine).score).toBe(20);
    await a.api("PATCH", "users/me", { isPublic: false });
    expect(
      (await a.api("GET", "leaderboards?period=month")).some(
        (row: any) => row.mine,
      ),
    ).toBeFalse();
  } finally {
    await a.remove();
  }
});
