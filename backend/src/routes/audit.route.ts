import { Router } from "express";
import { listAuditLogsController } from "../controllers/audit.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { auditLogQuerySchema } from "../validators/ehr.validator.js";

const router = Router();

router.use(authenticate);
router.get(
  "/",
  validate({ query: auditLogQuerySchema }),
  listAuditLogsController,
);

export default router;
