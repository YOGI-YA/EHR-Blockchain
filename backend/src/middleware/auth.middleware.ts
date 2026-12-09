import type { Request, Response, NextFunction } from "express";
import {
  HospitalVerificationStatus,
  type UserRole,
} from "../generated/prisma/client.js";
import { findSessionByTokenHash } from "../repositories/user.repository.js";
import { ApiError } from "../utils/ApiError.js";
import { hashSessionToken, SESSION_COOKIE_NAME } from "../utils/session.js";

export const authenticate = async (
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof rawToken !== "string" || rawToken.length === 0) {
      return next(
        new ApiError(
          401,
          "Authentication required",
          "AUTHENTICATION_REQUIRED",
        ),
      );
    }

    const session = await findSessionByTokenHash(hashSessionToken(rawToken));
    if (!session || session.revokedAt !== null) {
      return next(
        new ApiError(401, "Invalid or revoked session", "SESSION_INVALID"),
      );
    }

    if (session.expiresAt <= new Date()) {
      return next(new ApiError(401, "Session has expired", "SESSION_EXPIRED"));
    }

    if (!session.user.isActive) {
      return next(
        new ApiError(403, "Account has been deactivated", "ACCOUNT_DISABLED"),
      );
    }

    const hospitalStatus =
      session.user.doctorProfile?.hospital.verificationStatus ??
      session.user.hospitalAdminProfile?.hospital.verificationStatus;
    if (hospitalStatus === HospitalVerificationStatus.SUSPENDED) {
      return next(
        new ApiError(
          403,
          "Your affiliated hospital is currently suspended",
          "HOSPITAL_SUSPENDED",
        ),
      );
    }

    req.auth = {
      user: session.user,
      sessionId: session.id,
      csrfToken: session.csrfToken,
    };

    next();
  } catch (error) {
    next(error);
  }
};

export const authorize = (...allowedRoles: UserRole[]) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      return next(
        new ApiError(
          401,
          "Authentication required",
          "AUTHENTICATION_REQUIRED",
        ),
      );
    }

    if (!allowedRoles.includes(req.auth.user.role)) {
      return next(
        new ApiError(
          403,
          "You do not have permission to access this resource",
          "FORBIDDEN",
        ),
      );
    }

    next();
  };
};
