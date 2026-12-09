import crypto from "node:crypto";
import type { CookieOptions } from "express";
import { env } from "../config/env.js";

export const SESSION_COOKIE_NAME = "ehr_session";
export const CSRF_COOKIE_NAME = "ehr_csrf";

export function generateOpaqueToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString("hex");
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function getSessionExpiresAt(): Date {
  return new Date(Date.now() + env.SESSION_TTL_HOURS * 60 * 60 * 1000);
}

export function getSessionCookieOptions(expiresAt: Date): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: env.COOKIE_SECURE,
    expires: expiresAt,
    path: "/",
  };
}

export function getCsrfCookieOptions(expiresAt: Date): CookieOptions {
  return {
    httpOnly: false,
    sameSite: "lax",
    secure: env.COOKIE_SECURE,
    expires: expiresAt,
    path: "/",
  };
}

export function getClearedCookieOptions(httpOnly: boolean): CookieOptions {
  return {
    httpOnly,
    sameSite: "lax",
    secure: env.COOKIE_SECURE,
    path: "/",
  };
}
