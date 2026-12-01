import express from "express";
import {
  login,
  getMe,
  logout,
  updateInformation,
} from "../controllers/authController.js";
import authMiddleware from "../middleware/authMiddleware.js";
import adminMiddleware from "../middleware/adminMiddleware.js";
import { authLimiter } from "../middleware/rateLimitMiddleware.js";
import csrfMiddleware from "../middleware/csrfMiddleware.js";
import {
  setupAdminTwoFactor,
  confirmAdminTwoFactor,
} from "../controllers/adminTwoFactorController.js";
import {
  registerAdmin,
  verifyAdminEmail,
  createAdminSetupToken,
} from "../controllers/adminRegistrationController.js";

const router = express.Router();

router.post("/login", authLimiter, login);

router.get("/me", authMiddleware, getMe);

router.post("/logout", authMiddleware, csrfMiddleware, logout);

router.post("/admin/register", authLimiter, registerAdmin);

router.post("/admin/verify-email", authLimiter, verifyAdminEmail);

router.put(
  "/:id",
  authMiddleware,
  adminMiddleware,
  csrfMiddleware,
  updateInformation,
);
router.post("/admin/2fa/setup-token", authLimiter, createAdminSetupToken);

router.post("/admin/2fa/setup", authLimiter, setupAdminTwoFactor);

router.post("/admin/2fa/confirm", authLimiter, confirmAdminTwoFactor);

export default router;
