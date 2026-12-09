import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { errorMiddleware } from "./middleware/error.middleware.js";
import accessGrantRouter from "./routes/accessGrant.route.js";
import accessRequestRouter from "./routes/accessRequest.route.js";
import adminRouter from "./routes/admin.route.js";
import auditRouter from "./routes/audit.route.js";
import authRouter from "./routes/auth.route.js";
import doctorRouter from "./routes/doctor.route.js";
import healthRouter from "./routes/health.route.js";
import hospitalRouter from "./routes/hospital.route.js";
import notificationRouter from "./routes/notification.route.js";
import patientRouter from "./routes/patient.route.js";
import recordRouter from "./routes/record.route.js";
import { ApiError } from "./utils/ApiError.js";

const app = express();

app.use(helmet());
app.use(
  cors({
    origin: env.FRONTEND_URL,
    credentials: true,
    exposedHeaders: [
      "X-Content-SHA256",
      "X-Integrity-Status",
      "Content-Disposition",
    ],
  }),
);
app.use(cookieParser());
app.use(express.json({ limit: "100kb" }));

app.get("/", (_req, res) => {
  res.send("EHR is working correctly");
});

app.use("/api/auth", authRouter);
app.use("/api/admin", adminRouter);
app.use("/api/patients", patientRouter);
app.use("/api/doctors", doctorRouter);
app.use("/api/hospitals", hospitalRouter);
app.use("/api/records", recordRouter);
app.use("/api/access-requests", accessRequestRouter);
app.use("/api/access-grants", accessGrantRouter);
app.use("/api/audit-logs", auditRouter);
app.use("/api/notifications", notificationRouter);
app.use("/api", healthRouter);

app.use((_req, _res, next) => {
  next(new ApiError(404, "Route not found", "ROUTE_NOT_FOUND"));
});

app.use(errorMiddleware);

export default app;
