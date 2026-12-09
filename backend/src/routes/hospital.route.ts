import { Router } from "express";
import { z } from "zod";
import {
  applyHospitalController,
  createHospitalDoctorController,
  getHospitalByIdController,
  listHospitalDoctorsController,
  listHospitalsController,
  reissueHospitalDoctorInviteController,
  updateHospitalController,
  updateHospitalDoctorStatusController,
} from "../controllers/hospital.controller.js";
import { UserRole } from "../generated/prisma/client.js";
import { authenticate, authorize } from "../middleware/auth.middleware.js";
import { csrfProtection } from "../middleware/csrf.middleware.js";
import { authRateLimiter } from "../middleware/rateLimit.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import {
  createHospitalDoctorSchema,
  hospitalApplicationSchema,
  updateDoctorStatusSchema,
  updateHospitalSchema,
  uuidParamSchema,
} from "../validators/ehr.validator.js";

const hospitalDoctorParamsSchema = z.object({
  id: z.string().uuid("Invalid hospital ID"),
  doctorId: z.string().uuid("Invalid doctor ID"),
});

const router = Router();

// Public hospital onboarding application (creates PENDING hospital awaiting Super Admin approval)
router.post(
  "/apply",
  authRateLimiter,
  validate(hospitalApplicationSchema),
  applyHospitalController,
);

router.use(authenticate);

router.get("/", listHospitalsController);
router.get(
  "/:id",
  validate({ params: uuidParamSchema }),
  getHospitalByIdController,
);
router.patch(
  "/:id",
  csrfProtection,
  authorize(UserRole.HOSPITAL_ADMIN),
  validate({ params: uuidParamSchema, body: updateHospitalSchema }),
  updateHospitalController,
);
router.get(
  "/:id/doctors",
  authorize(UserRole.HOSPITAL_ADMIN),
  validate({ params: uuidParamSchema }),
  listHospitalDoctorsController,
);
router.post(
  "/:id/doctors",
  csrfProtection,
  authorize(UserRole.HOSPITAL_ADMIN),
  validate({ params: uuidParamSchema, body: createHospitalDoctorSchema }),
  createHospitalDoctorController,
);
router.post(
  "/:id/doctors/:doctorId/reissue-invite",
  csrfProtection,
  authorize(UserRole.HOSPITAL_ADMIN),
  validate({ params: hospitalDoctorParamsSchema }),
  reissueHospitalDoctorInviteController,
);
router.patch(
  "/:id/doctors/:doctorId",
  csrfProtection,
  authorize(UserRole.HOSPITAL_ADMIN),
  validate({
    params: hospitalDoctorParamsSchema,
    body: updateDoctorStatusSchema,
  }),
  updateHospitalDoctorStatusController,
);

export default router;
