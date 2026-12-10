import { Router } from "express";
import { z } from "zod";
import {
  listAdminHospitalsController,
  listPlatformAuditLogsController,
  onboardHospitalController,
  verifyHospitalController,
} from "../controllers/admin.controller.js";
import {
  HospitalVerificationStatus,
  UserRole,
} from "../generated/prisma/client.js";
import { authenticate, authorize } from "../middleware/auth.middleware.js";
import { csrfProtection } from "../middleware/csrf.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import {
  auditLogQuerySchema,
  hospitalApplicationSchema,
  uuidParamSchema,
  verifyHospitalSchema,
} from "../validators/ehr.validator.js";

const router = Router();

router.use(authenticate, authorize(UserRole.SUPER_ADMIN));

router.get(
  "/hospitals",
  validate({
    query: z.object({
      status: z.nativeEnum(HospitalVerificationStatus).optional(),
    }),
  }),
  listAdminHospitalsController,
);

router.post(
  "/hospitals",
  csrfProtection,
  validate(hospitalApplicationSchema),
  onboardHospitalController,
);

router.patch(
  "/hospitals/:id/verify",
  csrfProtection,
  validate({ params: uuidParamSchema, body: verifyHospitalSchema }),
  verifyHospitalController,
);

router.get(
  "/audit-logs",
  validate({ query: auditLogQuerySchema }),
  listPlatformAuditLogsController,
);

export default router;
