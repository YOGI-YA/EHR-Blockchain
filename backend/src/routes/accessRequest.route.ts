import { Router } from "express";
import {
  approveAccessRequestController,
  createAccessRequestController,
  listAccessRequestsController,
  rejectAccessRequestController,
} from "../controllers/access.controller.js";
import { UserRole } from "../generated/prisma/client.js";
import { authenticate, authorize } from "../middleware/auth.middleware.js";
import { csrfProtection } from "../middleware/csrf.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import {
  createAccessRequestSchema,
  decideAccessRequestSchema,
  listAccessRequestsQuerySchema,
} from "../validators/access.validator.js";
import { uuidParamSchema } from "../validators/ehr.validator.js";

const router = Router();

router.use(authenticate);

router.post(
  "/",
  csrfProtection,
  authorize(UserRole.DOCTOR),
  validate(createAccessRequestSchema),
  createAccessRequestController,
);

router.get(
  "/",
  authorize(UserRole.PATIENT, UserRole.DOCTOR),
  validate({ query: listAccessRequestsQuerySchema }),
  listAccessRequestsController,
);

router.patch(
  "/:id/approve",
  csrfProtection,
  authorize(UserRole.PATIENT),
  validate({ params: uuidParamSchema, body: decideAccessRequestSchema }),
  approveAccessRequestController,
);

router.patch(
  "/:id/reject",
  csrfProtection,
  authorize(UserRole.PATIENT),
  validate({ params: uuidParamSchema, body: decideAccessRequestSchema }),
  rejectAccessRequestController,
);

export default router;
