import express from "express";
import cors from "cors";
import helmet from "helmet";
import authRouter from "./modules/auth/auth.route.js";
import { errorHandler } from "./middleware/error.middleware.js";
import userRouter from "./modules/users/user.route.js";

const app = express();

app.use(express.json());
app.use(cors());
app.use(helmet());

app.use("/api/auth", authRouter);
app.use("/api/users", userRouter);

app.get("/health", (req, res) => {
    res.json({ status: "ok" });
});

app.use(errorHandler);

export default app;