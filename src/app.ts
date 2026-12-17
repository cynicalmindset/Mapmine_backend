import express from "express";
import cors from "cors";
import helmet from "helmet";
import auth from "./modules/auth/auth.route.js";
import users from "./modules/users/user.route.js";
import exploration from "./modules/exploration/exploration.routes.js";
import activities from "./modules/activities/activity.routes.js";
import { game } from "./modules/game.js";
import { community, reset } from "./modules/community.js";
import { preview, spots } from "./modules/spots.js";
import { errorHandler } from "./middleware/error.middleware.js";
import { authenticate } from "./middleware/auth.middleware.js";
import { prisma } from "./config/prisma.js";
const app = express();
const rates = new Map<string, number>();
setInterval(() => rates.clear(), 60000).unref();
app.use(
  helmet(),
  cors({ origin: (process.env.CORS_ORIGINS ?? "").split(",").filter(Boolean) }),
);
app.use((req, res, next) => {
  const id = crypto.randomUUID(),
    start = Date.now();
  res.set({ "X-Request-ID": id, "Cache-Control": "no-store" });
  res.once("finish", () =>
    console.log(
      JSON.stringify({
        id,
        status: res.statusCode,
        ms: Date.now() - start,
        method: req.method,
      }),
    ),
  );
  const auth = /^\/api\/auth/i.test(req.path);
  if (req.ip && req.path != "/health" && req.path != "/ready") {
    const key = req.ip + auth,
      count = (rates.get(key) ?? 0) + 1;
    rates.set(key, count);
    if (count > (auth ? 30 : 300))
      return res.status(429).json({ message: "Rate limit exceeded" });
  }
  next();
});
app.use(express.json({ limit: "128kb" }));
app.get("/health", (_, res) => {
  res.json({ status: "ok" });
});
app.get("/ready", async (_, res) => {
  try {
    await prisma.$queryRaw`SELECT postgis_version(),count(*) FROM "Territory" WHERE false`;
    res.json({ status: "ready" });
  } catch {
    res.status(503).json({ status: "unavailable" });
  }
});
app.use(preview);
app.use("/api/auth/reset", reset);
app.use("/api/auth", auth);
app.use("/api/users", users);
app.use("/api/exploration", exploration);
app.use("/api/activities", activities);
app.use("/api/spots", authenticate, spots);
app.use("/api", game, community);
app.use((_, res) => {
  res.status(404).json({ message: "Route not found" });
});
app.use(errorHandler);
export default app;
