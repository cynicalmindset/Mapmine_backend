import { Router } from "express";
import {
  registerUser,
  loginUser,
  refreshUser,
  logoutUser,
} from "./auth.controller.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { upload } from "../../middleware/upload.middleware.js";
import { updateAvatarController } from "../users/user.controller.js";

const router = Router();

router.post("/register", registerUser);
router.post("/login", loginUser);
router.post("/refresh", refreshUser);
router.post("/logout", logoutUser);
router.post(
  "/me/avatar",
  authenticate,
  upload.single("image"),
  updateAvatarController,
);

export default router;
