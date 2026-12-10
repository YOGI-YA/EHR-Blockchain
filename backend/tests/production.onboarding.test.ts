import crypto from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { UserRole } from "../src/generated/prisma/client.js";
import { hashPassword } from "../src/utils/password.js";

const createdUserIds: string[] = [];
const createdHospitalIds: string[] = [];

function syntheticEmail(tag: string): string {
  return `test-prod-${tag}-${crypto.randomUUID()}@synthetic.ehr.local`;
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

async function loginAs(email: string, password: string) {
  const res = await request(app).post("/api/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  const cookies = getCookieMap(res.headers["set-cookie"]);
  return {
    cookieHeader: `ehr_session=${cookies.ehr_session}; ehr_csrf=${cookies.ehr_csrf}`,
    csrfToken: cookies.ehr_csrf,
  };
}

describe("Production Onboarding, Invite Activation, Suspension Session Revocation & Lockout", () => {
  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { actorId: { in: createdUserIds } },
            { hospitalId: { in: createdHospitalIds } },
          ],
        },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    if (createdHospitalIds.length > 0) {
      await prisma.hospital.deleteMany({
        where: { id: { in: createdHospitalIds } },
      });
    }
    await prisma.$disconnect();
  });

  it("completes hospital apply -> super admin verify -> invite activation -> doctor invite -> suspension revokes sessions", async () => {
    const pass = "StrongPassword@2026";
    const superPassHash = await hashPassword(pass);

    const superEmail = syntheticEmail("super");
    const superAdmin = await prisma.user.create({
      data: {
        fullName: "Platform Governance Admin",
        email: superEmail,
        passwordHash: superPassHash,
        role: UserRole.SUPER_ADMIN,
        activatedAt: new Date(),
      },
    });
    createdUserIds.push(superAdmin.id);

    const superAuth = await loginAs(superEmail, pass);

    // 1. Public hospital onboarding application -> PENDING
    const hospAdminEmail = syntheticEmail("hosp-admin");
    const applyRes = await request(app)
      .post("/api/hospitals/apply")
      .send({
        hospitalName: "Apex Production Medical Center",
        registrationCode: `PROD-${crypto.randomUUID().slice(0, 8)}`,
        address: "12 Governance Blvd, Bengaluru",
        contactEmail: syntheticEmail("contact"),
        contactPhone: "+91-80-8888-9999",
        adminFullName: "Dr. Meenakshi Rao",
        adminEmail: hospAdminEmail,
      });
    expect(applyRes.status).toBe(201);
    const hospitalId = applyRes.body.data.hospital.id as string;
    const hospAdminId = applyRes.body.data.adminUser.id as string;
    createdHospitalIds.push(hospitalId);
    createdUserIds.push(hospAdminId);
    expect(applyRes.body.data.hospital.verificationStatus).toBe("PENDING");

    // 2. Super Admin approves hospital -> VERIFIED + generates invite link
    const verifyRes = await request(app)
      .patch(`/api/admin/hospitals/${hospitalId}/verify`)
      .set("Cookie", superAuth.cookieHeader)
      .set("x-csrf-token", superAuth.csrfToken)
      .send({ verificationStatus: "VERIFIED" });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.hospital.verificationStatus).toBe("VERIFIED");

    const adminInviteUrl = verifyRes.body.data.invitation.previewUrl as string;
    const adminToken = new URL(adminInviteUrl).searchParams.get("token")!;

    // Activate hospital admin account; token is single-use
    const adminActivate = await request(app)
      .post("/api/auth/accept-invite")
      .send({ token: adminToken, password: pass });
    expect(adminActivate.status).toBe(200);

    const replayInvite = await request(app)
      .post("/api/auth/accept-invite")
      .send({ token: adminToken, password: pass });
    expect(replayInvite.status).toBe(400);
    expect(replayInvite.body.errorCode).toBe("INVALID_INVITATION");

    const hospAdminAuth = await loginAs(hospAdminEmail, pass);

    // Non-super-admin cannot access /api/admin/*
    const unauthorizedAdminCall = await request(app)
      .get("/api/admin/hospitals")
      .set("Cookie", hospAdminAuth.cookieHeader);
    expect(unauthorizedAdminCall.status).toBe(403);

    // 3. Hospital Admin invites a Doctor -> Doctor activates -> logs in
    const docEmail = syntheticEmail("doc");
    const docInviteRes = await request(app)
      .post(`/api/hospitals/${hospitalId}/doctors`)
      .set("Cookie", hospAdminAuth.cookieHeader)
      .set("x-csrf-token", hospAdminAuth.csrfToken)
      .send({
        fullName: "Dr. Siddharth Nair",
        email: docEmail,
        specialization: "Oncology",
        licenseNumber: `MCI-PROD-${crypto.randomUUID().slice(0, 8)}`,
      });
    expect(docInviteRes.status).toBe(201);
    const docUser = docInviteRes.body.data.doctor;
    createdUserIds.push(docUser.id);

    const docToken = new URL(
      docInviteRes.body.data.invitation.previewUrl as string,
    ).searchParams.get("token")!;
    const docActivate = await request(app)
      .post("/api/auth/accept-invite")
      .send({ token: docToken, password: pass });
    expect(docActivate.status).toBe(200);

    const docAuth = await loginAs(docEmail, pass);
    const docMeBefore = await request(app)
      .get("/api/auth/me")
      .set("Cookie", docAuth.cookieHeader);
    expect(docMeBefore.status).toBe(200);

    // 4. Suspending Doctor immediately revokes existing session cookie
    const suspendDoc = await request(app)
      .patch(
        `/api/hospitals/${hospitalId}/doctors/${docUser.doctorProfile.id}`,
      )
      .set("Cookie", hospAdminAuth.cookieHeader)
      .set("x-csrf-token", hospAdminAuth.csrfToken)
      .send({ verificationStatus: "SUSPENDED" });
    expect(suspendDoc.status).toBe(200);

    const docMeAfterSuspend = await request(app)
      .get("/api/auth/me")
      .set("Cookie", docAuth.cookieHeader);
    expect(docMeAfterSuspend.status).toBe(401);
    expect(docMeAfterSuspend.body.errorCode).toBe("SESSION_INVALID");

    // 5. Suspending Hospital immediately revokes Hospital Admin's session
    const suspendHospital = await request(app)
      .patch(`/api/admin/hospitals/${hospitalId}/verify`)
      .set("Cookie", superAuth.cookieHeader)
      .set("x-csrf-token", superAuth.csrfToken)
      .send({ verificationStatus: "SUSPENDED" });
    expect(suspendHospital.status).toBe(200);

    const adminMeAfterSuspend = await request(app)
      .get("/api/auth/me")
      .set("Cookie", hospAdminAuth.cookieHeader);
    expect(adminMeAfterSuspend.status).toBe(401);
  });

  it("locks account after consecutive failed login attempts (423 ACCOUNT_LOCKED)", async () => {
    const email = syntheticEmail("lockout");
    const reg = await request(app).post("/api/auth/register").send({
      fullName: "Lockout Test Patient",
      email,
      password: "StrongPassword@2026",
    });
    expect(reg.status).toBe(201);
    createdUserIds.push(reg.body.data.user.id);

    for (let i = 0; i < 5; i++) {
      const attempt = await request(app).post("/api/auth/login").send({
        email,
        password: "WrongPassword@2026",
      });
      expect(attempt.status).toBe(401);
    }

    const lockedAttempt = await request(app).post("/api/auth/login").send({
      email,
      password: "StrongPassword@2026",
    });
    expect(lockedAttempt.status).toBe(423);
    expect(lockedAttempt.body.errorCode).toBe("ACCOUNT_LOCKED");
  });
});
