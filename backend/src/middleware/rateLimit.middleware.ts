import rateLimit from "express-rate-limit";

export const createAuthRateLimiter = (max = 20) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === "test" && process.env.ENABLE_RATE_LIMIT_TEST !== "true",
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        message: "Too many authentication attempts. Please try again later.",
        errorCode: "RATE_LIMIT_EXCEEDED",
        timestamp: new Date().toISOString(),
      });
    },
  });

export const authRateLimiter = createAuthRateLimiter();
