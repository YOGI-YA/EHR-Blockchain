import { Router } from "express";
import {
  acceptInviteController,
  loginController,
  logoutController,
  meController,
  registerController,
} from "../controllers/auth.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { csrfProtection } from "../middleware/csrf.middleware.js";
import { authRateLimiter } from "../middleware/rateLimit.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import {
  acceptInviteSchema,
  loginSchema,
  registerSchema,
} from "../validators/auth.validator.js";

const router = Router();

router.post(
  "/register",
  authRateLimiter,
  validate(registerSchema),
  registerController,
);

router.post(
  "/login",
  authRateLimiter,
  validate(loginSchema),
  loginController,
);

router.post(
  "/accept-invite",
  authRateLimiter,
  validate(acceptInviteSchema),
  acceptInviteController,
);

router.post("/logout", authenticate, csrfProtection, logoutController);

router.get("/me", authenticate, meController);

export default router;
