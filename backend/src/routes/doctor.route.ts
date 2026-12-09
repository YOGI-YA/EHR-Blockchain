import { Router } from "express";
import {
  getDoctorPatientsController,
  getMyDoctorProfileController,
  listVerifiedDoctorsController,
  searchPatientController,
} from "../controllers/doctor.controller.js";
import { UserRole } from "../generated/prisma/client.js";
import { authenticate, authorize } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { searchPatientQuerySchema } from "../validators/ehr.validator.js";

const router = Router();

router.use(authenticate);

router.get("/", listVerifiedDoctorsController);
router.get("/me", authorize(UserRole.DOCTOR), getMyDoctorProfileController);
router.get(
  "/patients",
  authorize(UserRole.DOCTOR),
  getDoctorPatientsController,
);
router.get(
  "/patients/search",
  authorize(UserRole.DOCTOR, UserRole.HOSPITAL_ADMIN),
  validate({ query: searchPatientQuerySchema }),
  searchPatientController,
);

export default router;
