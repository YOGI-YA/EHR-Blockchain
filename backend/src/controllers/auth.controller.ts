import type { Request, Response, NextFunction } from "express";
import {
  acceptInvitation,
  loginUser,
  logoutSession,
  registerPatient,
} from "../services/auth.service.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import {
  CSRF_COOKIE_NAME,
  getClearedCookieOptions,
  getCsrfCookieOptions,
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
} from "../utils/session.js";
import type {
  AcceptInviteInput,
  LoginInput,
  RegisterInput,
} from "../validators/auth.validator.js";

function setAuthCookies(
  res: Response,
  sessionToken: string,
  csrfToken: string,
  expiresAt: Date,
): void {
  res.cookie(
    SESSION_COOKIE_NAME,
    sessionToken,
    getSessionCookieOptions(expiresAt),
  );
  res.cookie(CSRF_COOKIE_NAME, csrfToken, getCsrfCookieOptions(expiresAt));
}

export const registerController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const input = req.body as RegisterInput;
    const { user, sessionToken, csrfToken, expiresAt } = await registerPatient(
      input,
      {
        ipAddress: req.ip,
        userAgent: req.get("user-agent"),
      },
    );

    setAuthCookies(res, sessionToken, csrfToken, expiresAt);

    res.status(201).json(
      new ApiResponse({
        statusCode: 201,
        message: "Patient account registered successfully",
        data: {
          user,
          csrfToken,
        },
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const loginController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const input = req.body as LoginInput;
    const { user, sessionToken, csrfToken, expiresAt } = await loginUser(
      input,
      {
        ipAddress: req.ip,
        userAgent: req.get("user-agent"),
      },
    );

    setAuthCookies(res, sessionToken, csrfToken, expiresAt);

    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Logged in successfully",
        data: {
          user,
          csrfToken,
        },
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const acceptInviteController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const input = req.body as AcceptInviteInput;
    const user = await acceptInvitation(input);

    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Account activated successfully. You may now sign in.",
        data: { user },
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const logoutController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    if (req.auth) {
      await logoutSession(req.auth.sessionId, req.auth.user.id);
    }

    res.clearCookie(SESSION_COOKIE_NAME, getClearedCookieOptions(true));
    res.clearCookie(CSRF_COOKIE_NAME, getClearedCookieOptions(false));

    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Logged out successfully",
        data: null,
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const meController = (req: Request, res: Response): void => {
  res.status(200).json(
    new ApiResponse({
      statusCode: 200,
      message: "Authenticated user fetched successfully",
      data: {
        user: req.auth!.user,
        csrfToken: req.auth!.csrfToken,
      },
    }),
  );
};
