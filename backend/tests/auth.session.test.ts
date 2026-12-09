import crypto from "node:crypto";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { UserRole } from "../src/generated/prisma/client.js";
import { authenticate, authorize } from "../src/middleware/auth.middleware.js";
import { csrfProtection } from "../src/middleware/csrf.middleware.js";
import { errorMiddleware } from "../src/middleware/error.middleware.js";
import { createAuthRateLimiter } from "../src/middleware/rateLimit.middleware.js";
import { hashSessionToken } from "../src/utils/session.js";

const createdUserIds: string[] = [];

function syntheticEmail(tag: string): string {
  return `test-auth-${tag}-${crypto.randomUUID()}@synthetic.ehr.local`;
}

function getCookieMap(setCookieHeader: string[] | string | undefined) {
  const cookies = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  const map: Record<string, string> = {};
  for (const raw of cookies) {
    const [pair] = raw.split(";");
    const eqIndex = pair.indexOf("=");
    if (eqIndex > 0) {
      map[pair.slice(0, eqIndex)] = pair.slice(eqIndex + 1);
    }
  }
  return map;
}

describe("Phase 2 Auth: login, logout, /me, session expiry, CSRF, RBAC, rate limiting", () => {
  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { actorId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  });

  it("logs in with valid credentials, fetches /me, enforces CSRF on logout, and revokes session", async () => {
    const email = syntheticEmail("flow");
    const password = "StrongPassword@2026";

    const regRes = await request(app).post("/api/auth/register").send({
      fullName: "Meera Nair",
      email,
      password,
    });
    expect(regRes.status).toBe(201);
    createdUserIds.push(regRes.body.data.user.id);

    // Login with valid credentials
    const loginRes = await request(app).post("/api/auth/login").send({
      email: email.toUpperCase(),
      password,
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.email).toBe(email.toLowerCase());
    expect(loginRes.body.data.user.passwordHash).toBeUndefined();

    const cookies = getCookieMap(loginRes.headers["set-cookie"]);
    expect(cookies.ehr_session).toBeTruthy();
    expect(cookies.ehr_csrf).toBeTruthy();
    const cookieHeader = `ehr_session=${cookies.ehr_session}; ehr_csrf=${cookies.ehr_csrf}`;

    // GET /api/auth/me succeeds
    const meRes = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookieHeader);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.id).toBe(regRes.body.data.user.id);
    expect(meRes.body.data.csrfToken).toBe(cookies.ehr_csrf);

    // Logout without CSRF header is blocked (403)
    const badLogoutRes = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", cookieHeader);
    expect(badLogoutRes.status).toBe(403);
    expect(badLogoutRes.body.errorCode).toBe("CSRF_TOKEN_INVALID");

    // Logout with matching CSRF header succeeds (200)
    const logoutRes = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", cookieHeader)
      .set("x-csrf-token", cookies.ehr_csrf);
    expect(logoutRes.status).toBe(200);

    // Old session cookie is now rejected (401 SESSION_INVALID)
    const afterLogoutMe = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookieHeader);
    expect(afterLogoutMe.status).toBe(401);
    expect(afterLogoutMe.body.errorCode).toBe("SESSION_INVALID");
  });

  it("rejects invalid login credentials uniformly with 401 INVALID_CREDENTIALS", async () => {
    const email = syntheticEmail("bad-creds");
    const regRes = await request(app).post("/api/auth/register").send({
      fullName: "Rohan Das",
      email,
      password: "StrongPassword@2026",
    });
    expect(regRes.status).toBe(201);
    createdUserIds.push(regRes.body.data.user.id);

    const wrongPass = await request(app).post("/api/auth/login").send({
      email,
      password: "WrongPassword@2026",
    });
    expect(wrongPass.status).toBe(401);
    expect(wrongPass.body.errorCode).toBe("INVALID_CREDENTIALS");

    const unknownEmail = await request(app).post("/api/auth/login").send({
      email: syntheticEmail("nonexistent"),
      password: "StrongPassword@2026",
    });
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body.errorCode).toBe("INVALID_CREDENTIALS");
  });

  it("rejects unauthenticated requests and expired sessions", async () => {
    const unauthRes = await request(app).get("/api/auth/me");
    expect(unauthRes.status).toBe(401);
    expect(unauthRes.body.errorCode).toBe("AUTHENTICATION_REQUIRED");

    const email = syntheticEmail("expired");
    const regRes = await request(app).post("/api/auth/register").send({
      fullName: "Expired Session User",
      email,
      password: "StrongPassword@2026",
    });
    expect(regRes.status).toBe(201);
    createdUserIds.push(regRes.body.data.user.id);

    const cookies = getCookieMap(regRes.headers["set-cookie"]);
    const tokenHash = hashSessionToken(cookies.ehr_session);

    await prisma.session.update({
      where: { tokenHash },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const expiredRes = await request(app)
      .get("/api/auth/me")
      .set("Cookie", `ehr_session=${cookies.ehr_session}`);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.errorCode).toBe("SESSION_EXPIRED");
  });

  it("enforces role-based authorization via authorize() middleware", async () => {
    const email = syntheticEmail("rbac");
    const regRes = await request(app).post("/api/auth/register").send({
      fullName: "RBAC Patient",
      email,
      password: "StrongPassword@2026",
    });
    expect(regRes.status).toBe(201);
    createdUserIds.push(regRes.body.data.user.id);

    const cookies = getCookieMap(regRes.headers["set-cookie"]);
    const cookieHeader = `ehr_session=${cookies.ehr_session}; ehr_csrf=${cookies.ehr_csrf}`;

    const rbacApp = express();
    rbacApp.use(cookieParser());
    rbacApp.use(express.json());
    rbacApp.get(
      "/patient-only",
      authenticate,
      authorize(UserRole.PATIENT),
      (_req, res) => res.status(200).json({ ok: true }),
    );
    rbacApp.post(
      "/doctor-only",
      authenticate,
      csrfProtection,
      authorize(UserRole.DOCTOR),
      (_req, res) => res.status(200).json({ ok: true }),
    );
    rbacApp.use(errorMiddleware);

    const patientRes = await request(rbacApp)
      .get("/patient-only")
      .set("Cookie", cookieHeader);
    expect(patientRes.status).toBe(200);

    const forbiddenRes = await request(rbacApp)
      .post("/doctor-only")
      .set("Cookie", cookieHeader)
      .set("x-csrf-token", cookies.ehr_csrf);
    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.body.errorCode).toBe("FORBIDDEN");
  });

  it("enforces auth rate limiting when threshold is exceeded", async () => {
    const prev = process.env.ENABLE_RATE_LIMIT_TEST;
    process.env.ENABLE_RATE_LIMIT_TEST = "true";
    try {
      const rateApp = express();
      rateApp.post("/limited", createAuthRateLimiter(2), (_req, res) => {
        res.status(200).json({ ok: true });
      });

      const r1 = await request(rateApp).post("/limited");
      const r2 = await request(rateApp).post("/limited");
      const r3 = await request(rateApp).post("/limited");

      expect(r1.status).toBe(200);
      expect(r2.status).toBe(200);
      expect(r3.status).toBe(429);
      expect(r3.body.errorCode).toBe("RATE_LIMIT_EXCEEDED");
    } finally {
      if (prev === undefined) {
        delete process.env.ENABLE_RATE_LIMIT_TEST;
      } else {
        process.env.ENABLE_RATE_LIMIT_TEST = prev;
      }
    }
  });
});
