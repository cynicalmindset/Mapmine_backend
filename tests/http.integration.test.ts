import { test, expect } from "bun:test";
import request from "supertest";
import app from "../src/app.js";
import { player } from "./helpers/player.js";
test("HTTP readiness, errors, account lifecycle and session invalidation", async () => {
  const http = request(app);
  await http.get("/ready").expect(200);
  await http.get("/api/missing").expect(404);
  await http
    .post("/api/auth/login")
    .set("Content-Type", "application/json")
    .send("{")
    .expect(400);
  for (const path of [
    "spots",
    "territories",
    "admin/events",
    "leaderboards",
    "badges",
    "notifications",
    "activities/active",
  ])
    await http.get("/api/" + path).expect(401);
  const a = await player();
  try {
    await a.api("PUT", "preferences", { notify: true }, 204);
    await a.api(
      "PUT",
      "devices",
      { token: "ExpoPushToken[" + a.id + "]" },
      204,
    );
    await a.api("GET", "discover?q=" + a.data.username);
    await a.api(
      "POST",
      "reports",
      { kind: "user", reason: "test", target: a.id },
      204,
    );
    const activity = await a.api("POST", "activities/start", {}, 201);
    expect((await a.api("GET", "activities/active")).id).toBe(activity.id);
    await a.api("POST", "activities/" + activity.id + "/cancel", {}, 204);
    expect((await a.api("GET", "activities"))[0].status).toBe("CANCELLED");
    await a.api("POST", "auth/logout-all", {}, 204);
    await a.api("GET", "users/me", undefined, 401);
    await a.api("POST", "auth/refresh", { refreshToken: a.refreshToken }, 401);
  } finally {
    await a.remove();
  }
});
