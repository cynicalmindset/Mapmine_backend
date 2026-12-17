import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import {
  getCellsController,
  syncController,
} from "./exploration.controller.js";

const router = Router();

router.post("/sync", authenticate, syncController);
router.get("/cells", authenticate, getCellsController);

export default router;
