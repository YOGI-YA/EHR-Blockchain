import { Router } from "express";
import {
  anchorRecordController,
  downloadRecordController,
  getRecordByIdController,
  listRecordsController,
  uploadRecordController,
  verifyRecordController,
} from "../controllers/record.controller.js";
import { UserRole } from "../generated/prisma/client.js";
import { authenticate, authorize } from "../middleware/auth.middleware.js";
import { csrfProtection } from "../middleware/csrf.middleware.js";
import { uploadRecordMiddleware } from "../middleware/upload.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { uuidParamSchema } from "../validators/ehr.validator.js";
import { listRecordsQuerySchema } from "../validators/record.validator.js";

const router = Router();

router.use(authenticate);

router.post(
  "/",
  csrfProtection,
  authorize(UserRole.DOCTOR, UserRole.HOSPITAL_ADMIN),
  uploadRecordMiddleware,
  uploadRecordController,
);

router.get(
  "/",
  validate({ query: listRecordsQuerySchema }),
  listRecordsController,
);

router.get(
  "/:id",
  validate({ params: uuidParamSchema }),
  getRecordByIdController,
);

router.get(
  "/:id/verify",
  validate({ params: uuidParamSchema }),
  verifyRecordController,
);

router.get(
  "/:id/download",
  validate({ params: uuidParamSchema }),
  downloadRecordController,
);

router.post(
  "/:id/anchor",
  csrfProtection,
  authorize(UserRole.DOCTOR, UserRole.HOSPITAL_ADMIN),
  validate({ params: uuidParamSchema }),
  anchorRecordController,
);

export default router;
