import { Router } from "express";
import {
  listNotificationsController,
  markNotificationReadController,
} from "../controllers/notification.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { csrfProtection } from "../middleware/csrf.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import {
  paginationQuerySchema,
  uuidParamSchema,
} from "../validators/ehr.validator.js";

const router = Router();

router.use(authenticate);
router.get(
  "/",
  validate({ query: paginationQuerySchema }),
  listNotificationsController,
);
router.patch(
  "/:id/read",
  csrfProtection,
  validate({ params: uuidParamSchema }),
  markNotificationReadController,
);

export default router;
