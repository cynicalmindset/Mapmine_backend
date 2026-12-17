import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import {
  deleteSocialController,
  getmecontroller,
  getPublicProfileController,
  updateProfileController,
  upsertSocialController,
} from "./user.controller.js";

const router = Router();

router.get("/me", authenticate, getmecontroller);
router.patch("/me", authenticate, updateProfileController);
router.get("/:username", getPublicProfileController);
router.put("/me/social-links", authenticate, upsertSocialController);
router.delete(
  "/me/social-links/:platform",
  authenticate,
  deleteSocialController,
);

export default router;
