import { Router } from "express";
import {
  getMyPatientProfileController,
  getPatientByIdController,
  updateMyPatientProfileController,
} from "../controllers/patient.controller.js";
import { UserRole } from "../generated/prisma/client.js";
import { authenticate, authorize } from "../middleware/auth.middleware.js";
import { csrfProtection } from "../middleware/csrf.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import {
  updatePatientProfileSchema,
  uuidParamSchema,
} from "../validators/ehr.validator.js";

const router = Router();

router.use(authenticate);

router.get("/me", authorize(UserRole.PATIENT), getMyPatientProfileController);
router.patch(
  "/me",
  csrfProtection,
  authorize(UserRole.PATIENT),
  validate(updatePatientProfileSchema),
  updateMyPatientProfileController,
);
router.get(
  "/:id",
  validate({ params: uuidParamSchema }),
  getPatientByIdController,
);

export default router;
