import { Router } from "express";
import {
  createAccessGrantController,
  listAccessGrantsController,
  revokeAccessGrantController,
} from "../controllers/access.controller.js";
import { UserRole } from "../generated/prisma/client.js";
import { authenticate, authorize } from "../middleware/auth.middleware.js";
import { csrfProtection } from "../middleware/csrf.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import {
  createAccessGrantSchema,
  listAccessGrantsQuerySchema,
} from "../validators/access.validator.js";
import { uuidParamSchema } from "../validators/ehr.validator.js";

const router = Router();

router.use(authenticate);

router.get(
  "/",
  authorize(UserRole.PATIENT, UserRole.DOCTOR),
  validate({ query: listAccessGrantsQuerySchema }),
  listAccessGrantsController,
);

router.post(
  "/",
  csrfProtection,
  authorize(UserRole.PATIENT),
  validate(createAccessGrantSchema),
  createAccessGrantController,
);

router.delete(
  "/:id",
  csrfProtection,
  authorize(UserRole.PATIENT),
  validate({ params: uuidParamSchema }),
  revokeAccessGrantController,
);

export default router;
