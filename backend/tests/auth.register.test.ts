import crypto from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { hashSessionToken } from "../src/utils/session.js";

const createdUserIds: string[] = [];

function syntheticEmail(tag: string): string {
  return `test-${tag}-${crypto.randomUUID()}@synthetic.ehr.local`;
}

function extractCookieValue(
  setCookieHeader: string[] | string | undefined,
  cookieName: string,
): string | undefined {
  const cookies = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  const prefix = `${cookieName}=`;
  const match = cookies.find((c) => c.startsWith(prefix));
  if (!match) return undefined;
  return match.slice(prefix.length).split(";")[0];
}

describe("POST /api/auth/register (Patient Registration)", () => {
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

  it("registers a new patient with Argon2id hash, PatientProfile, AuditLog, and HttpOnly session cookie", async () => {
    const email = syntheticEmail("valid");
    const res = await request(app).post("/api/auth/register").send({
      fullName: "  Ananya Verma  ",
      email,
      password: "StrongPassword@2026",
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user).toMatchObject({
      fullName: "Ananya Verma",
      email: email.toLowerCase(),
      role: "PATIENT",
      isActive: true,
    });
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(res.body.data.user.password).toBeUndefined();
    expect(res.body.data.user.patientProfile?.opaqueId).toBeTruthy();
    expect(res.body.data.csrfToken).toBeTruthy();

    // Helmet security headers
    expect(res.headers["x-content-type-options"]).toBe("nosniff");

    const userId = res.body.data.user.id as string;
    createdUserIds.push(userId);

    // Cookie assertions
    const setCookies = res.headers["set-cookie"] as unknown as string[];
    const sessionCookieHeader = setCookies.find((c) =>
      c.startsWith("ehr_session="),
    );
    expect(sessionCookieHeader).toBeDefined();
    expect(sessionCookieHeader).toContain("HttpOnly");
    expect(sessionCookieHeader).toContain("SameSite=Lax");

    const rawSessionToken = extractCookieValue(setCookies, "ehr_session");
    expect(rawSessionToken).toBeTruthy();

    // Verify persisted DB state
    const dbUser = await prisma.user.findUnique({
      where: { id: userId },
      include: { patientProfile: true, sessions: true, auditLogs: true },
    });
    expect(dbUser).not.toBeNull();
    expect(dbUser!.passwordHash.startsWith("$argon2id$")).toBe(true);
    expect(dbUser!.patientProfile).not.toBeNull();
    expect(dbUser!.sessions).toHaveLength(1);
    expect(dbUser!.sessions[0].tokenHash).toBe(
      hashSessionToken(rawSessionToken!),
    );
    expect(dbUser!.sessions[0].tokenHash).not.toBe(rawSessionToken);
    expect(dbUser!.auditLogs).toHaveLength(1);
    expect(dbUser!.auditLogs[0].action).toBe("PATIENT_REGISTERED");
  });

  it("ignores any role supplied by the client and always creates a PATIENT account", async () => {
    const email = syntheticEmail("role-tamper");
    const res = await request(app).post("/api/auth/register").send({
      fullName: "Role Tamper Test",
      email,
      password: "StrongPassword@2026",
      role: "HOSPITAL_ADMIN",
    });

    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe("PATIENT");
    createdUserIds.push(res.body.data.user.id);
  });

  it("rejects duplicate email registration (case-insensitive) with 409 EMAIL_ALREADY_EXISTS", async () => {
    const email = syntheticEmail("dup");
    const first = await request(app).post("/api/auth/register").send({
      fullName: "First Patient",
      email,
      password: "StrongPassword@2026",
    });
    expect(first.status).toBe(201);
    createdUserIds.push(first.body.data.user.id);

    const second = await request(app).post("/api/auth/register").send({
      fullName: "Duplicate Patient",
      email: email.toUpperCase(),
      password: "StrongPassword@2026",
    });

    expect(second.status).toBe(409);
    expect(second.body.success).toBe(false);
    expect(second.body.errorCode).toBe("EMAIL_ALREADY_EXISTS");
  });

  it("rejects invalid email and weak password with 400 VALIDATION_ERROR", async () => {
    const res = await request(app).post("/api/auth/register").send({
      fullName: "Invalid User",
      email: "bad-email",
      password: "123",
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errorCode).toBe("VALIDATION_ERROR");
  });
});
