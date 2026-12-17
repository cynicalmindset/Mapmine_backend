import { expect, test } from "bun:test";
import { player, course } from "./helpers/player.js";
import { requestApp } from "./helpers/http.js";
import { prisma } from "../src/config/prisma.js";
import { processJob } from "../src/modules/rewards.js";
test("registration, moderation, course coverage, concurrent records, ownership and rewards", async () => {
  const a = await player(),
    b = await player(),
    c = await player();
  try {
    const id = await course(a.api, 9000);
    const finish = () => a.api("POST", "activities/" + id + "/finish");
    const [one, two] = await Promise.all([finish(), finish()]);
    expect(one).toEqual(two);
    expect(one.territoryEligible).toBe(true);
    expect(one.newCells).toBeGreaterThan(0);
    const create = () =>
      requestApp<any>("POST", "/api/territories", {
        headers: a.headers,
        json: { activityId: id, name: "Test lap" },
      });
    const results = await Promise.all([create(), create()]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const t = results.find((r) => r.status === 201)!.body.id;
    await b.api(
      "POST",
      "territories/" + t + "/challenges",
      { category: "RUN" },
      409,
    );
    const approve = { target: t, kind: "approve", reason: "Fixture" };
    await b.api("POST", "admin/actions", approve, 403);
    await prisma.user.update({ where: { id: a.id }, data: { admin: true } });
    await a.api("POST", "admin/actions", approve, 204);
    expect((await b.api("GET", "territories/" + t)).approved).toBe(true);
    expect(
      (await b.api("GET", "territories?lat=10&lng=20")).length,
    ).toBeGreaterThan(0);
    const wrong = await course(b.api, 6000, t, 1);
    await b.api("POST", "activities/" + wrong + "/finish");
    await b.api("POST", "challenges/" + wrong + "/complete", {}, 409);
    const [x, y] = await Promise.all([
      course(b.api, 6000, t),
      course(c.api, 5000, t),
    ]);
    await Promise.all([
      b.api("POST", "activities/" + x + "/finish"),
      c.api("POST", "activities/" + y + "/finish"),
    ]);
    await Promise.all([
      b.api("POST", "challenges/" + x + "/complete"),
      c.api("POST", "challenges/" + y + "/complete"),
    ]);
    expect((await c.api("POST", "challenges/" + y + "/complete")).won).toBe(
      true,
    );
    expect((await a.api("GET", "territories/" + t)).owner).toBe(c.id);
    expect((await a.api("GET", "users/me")).stats.territories).toBe(0);
    expect((await c.api("GET", "users/me")).stats.territories).toBe(1);
    expect((await a.api("GET", "notifications")).unread).toBeGreaterThan(0);
    await a.api("POST", "notifications/all/read", {}, 204);
    expect(
      (await c.api("GET", "leaderboards?metric=time&territory=" + t))[0].mine,
    ).toBe(true);
    for (let i = 0; i < 500 && (await processJob()); i++) {}
    expect(
      (await c.api("GET", "badges")).some((v: any) => v.badge === "conquest"),
    ).toBe(true);
    await c.api("PUT", "badges", { badges: ["conquest"] }, 204);
    expect((await c.api("GET", "users/me")).Award[0].badge).toBe("conquest");
  } finally {
    await a.remove();
    await b.remove();
    await c.remove();
  }
}, 30000);
test("spot visibility, saved references, revocation and privacy", async () => {
  const a = await player(),
    b = await player();
  try {
    const s = await a.api(
      "POST",
      "spots",
      {
        name: "Hill",
        category: "park",
        lat: 1,
        lng: 2,
        description: "view",
        visibility: "PUBLIC",
      },
      201,
    );
    const path = "spots/" + s.id;
    expect(
      (await b.api("GET", "spots?lat=1&lng=2")).some((v: any) => v.id === s.id),
    ).toBe(true);
    await b.api("PUT", path + "/save", {}, 204);
    expect((await b.api("GET", "spots/saved")).length).toBe(1);
    await b.api("PATCH", path, { visibility: "PRIVATE" }, 404);
    await a.api("PATCH", path, { visibility: "UNLISTED" });
    const { token } = await a.api("POST", path + "/shares", {}, 201);
    expect((await requestApp("GET", "/s/" + token)).status).toBe(200);
    await a.api("DELETE", path + "/shares/" + token, {}, 204);
    expect((await requestApp("GET", "/s/" + token)).status).toBe(404);
    await a.api("PATCH", path, { visibility: "PRIVATE" });
    await b.api("GET", path, undefined, 404);
    expect(await b.api("GET", "spots/saved")).toEqual([]);
    await b.api("DELETE", path + "/save", {}, 204);
    await a.api("DELETE", path, {}, 204);
  } finally {
    await a.remove();
    await b.remove();
  }
});
