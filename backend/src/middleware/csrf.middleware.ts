import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { ApiError } from "../utils/ApiError.js";
import { CSRF_COOKIE_NAME } from "../utils/session.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verifies that state-changing authenticated requests carry both a matching
 * CSRF cookie and `x-csrf-token` header bound to the server-side session.
 */
export const csrfProtection = (
  req: Request,
  _res: Response,
  next: NextFunction,
): void => {
  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    return next();
  }

  if (!req.auth) {
    return next(
      new ApiError(401, "Authentication required", "AUTHENTICATION_REQUIRED"),
    );
  }

  const headerToken = req.get("x-csrf-token");
  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];

  if (
    typeof headerToken !== "string" ||
    typeof cookieToken !== "string" ||
    !timingSafeEqualString(headerToken, req.auth.csrfToken) ||
    !timingSafeEqualString(cookieToken, req.auth.csrfToken)
  ) {
    return next(
      new ApiError(403, "Invalid or missing CSRF token", "CSRF_TOKEN_INVALID"),
    );
  }

  next();
};
