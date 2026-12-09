import crypto from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import {
  AccessGrantStatus,
  NotificationType,
  UserRole,
} from "../src/generated/prisma/client.js";
import { hashPassword } from "../src/utils/password.js";

const createdUserIds: string[] = [];
const createdHospitalIds: string[] = [];

function syntheticEmail(tag: string): string {
  return `test-p3-${tag}-${crypto.randomUUID()}@synthetic.ehr.local`;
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
    user: res.body.data.user,
  };
}

describe("Phase 3 Core EHR APIs, Hospital Isolation, and IDOR Protection", () => {
  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.accessGrant.deleteMany({
        where: {
          OR: [
            { patient: { userId: { in: createdUserIds } } },
            { doctor: { userId: { in: createdUserIds } } },
          ],
        },
      });
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { actorId: { in: createdUserIds } },
            { hospitalId: { in: createdHospitalIds } },
          ],
        },
      });
      await prisma.notification.deleteMany({
        where: { recipientId: { in: createdUserIds } },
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

  it("enforces hospital admin isolation, provisions doctor, enforces doctor grant checks, and isolates notifications", async () => {
    const sharedPass = "StrongPassword@2026";
    const passwordHash = await hashPassword(sharedPass);

    // Create two synthetic hospitals and admins
    const hospitalA = await prisma.hospital.create({
      data: {
        name: "Synthetic Hospital A",
        registrationCode: `REG-A-${crypto.randomUUID().slice(0, 8)}`,
        address: "1 Alpha Road",
        contactEmail: syntheticEmail("hosp-a"),
        contactPhone: "+91-80-1111-1111",
      },
    });
    const hospitalB = await prisma.hospital.create({
      data: {
        name: "Synthetic Hospital B",
        registrationCode: `REG-B-${crypto.randomUUID().slice(0, 8)}`,
        address: "2 Beta Road",
        contactEmail: syntheticEmail("hosp-b"),
        contactPhone: "+91-80-2222-2222",
      },
    });
    createdHospitalIds.push(hospitalA.id, hospitalB.id);

    const adminAEmail = syntheticEmail("admin-a");
    const adminA = await prisma.user.create({
      data: {
        fullName: "Admin Alpha",
        email: adminAEmail,
        passwordHash,
        role: UserRole.HOSPITAL_ADMIN,
        hospitalAdminProfile: { create: { hospitalId: hospitalA.id } },
      },
    });
    createdUserIds.push(adminA.id);

    // Register two patients via public API
    const p1Res = await request(app).post("/api/auth/register").send({
      fullName: "Patient One",
      email: syntheticEmail("p1"),
      password: sharedPass,
    });
    const p2Res = await request(app).post("/api/auth/register").send({
      fullName: "Patient Two",
      email: syntheticEmail("p2"),
      password: sharedPass,
    });
    expect(p1Res.status).toBe(201);
    expect(p2Res.status).toBe(201);

    const p1User = p1Res.body.data.user;
    const p2User = p2Res.body.data.user;
    createdUserIds.push(p1User.id, p2User.id);

    const p1Auth = await loginAs(p1User.email, sharedPass);
    const adminAAuth = await loginAs(adminAEmail, sharedPass);

    // 1. Patient dashboard & profile update
    const p1Me = await request(app)
      .get("/api/patients/me")
      .set("Cookie", p1Auth.cookieHeader);
    expect(p1Me.status).toBe(200);
    expect(p1Me.body.data.profile.opaqueId).toBe(p1User.patientProfile.opaqueId);

    const p1Update = await request(app)
      .patch("/api/patients/me")
      .set("Cookie", p1Auth.cookieHeader)
      .set("x-csrf-token", p1Auth.csrfToken)
      .send({ bloodGroup: "O+", gender: "Female" });
    expect(p1Update.status).toBe(200);
    expect(p1Update.body.data.profile.bloodGroup).toBe("O+");

    // 2. IDOR: Patient 1 cannot read Patient 2's profile
    const idorPatientRes = await request(app)
      .get(`/api/patients/${p2User.patientProfile.id}`)
      .set("Cookie", p1Auth.cookieHeader);
    expect(idorPatientRes.status).toBe(403);

    // 3. Hospital Admin A cannot view arbitrary patient profiles
    const adminPatientAttempt = await request(app)
      .get(`/api/patients/${p1User.patientProfile.id}`)
      .set("Cookie", adminAAuth.cookieHeader);
    expect(adminPatientAttempt.status).toBe(403);

    // 4. Hospital Admin A cannot provision doctors under Hospital B
    const docEmail = syntheticEmail("doc");
    const crossHospAttempt = await request(app)
      .post(`/api/hospitals/${hospitalB.id}/doctors`)
      .set("Cookie", adminAAuth.cookieHeader)
      .set("x-csrf-token", adminAAuth.csrfToken)
      .send({
        fullName: "Dr. Cross Hospital",
        email: docEmail,
        specialization: "Neurology",
        licenseNumber: `LIC-${crypto.randomUUID().slice(0, 8)}`,
      });
    expect(crossHospAttempt.status).toBe(403);

    // 5. Hospital Admin A provisions a doctor under Hospital A via invitation flow
    const provDocRes = await request(app)
      .post(`/api/hospitals/${hospitalA.id}/doctors`)
      .set("Cookie", adminAAuth.cookieHeader)
      .set("x-csrf-token", adminAAuth.csrfToken)
      .send({
        fullName: "Dr. Arjun Mehta",
        email: docEmail,
        specialization: "Cardiology",
        licenseNumber: `LIC-${crypto.randomUUID().slice(0, 8)}`,
      });
    expect(provDocRes.status).toBe(201);
    const doctorUser = provDocRes.body.data.doctor;
    createdUserIds.push(doctorUser.id);

    const previewUrl = provDocRes.body.data.invitation.previewUrl as string;
    const inviteToken = new URL(previewUrl).searchParams.get("token")!;
    expect(inviteToken).toBeTruthy();

    // Unactivated doctor cannot sign in yet
    const preActivateLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: docEmail, password: sharedPass });
    expect(preActivateLogin.status).toBe(403);
    expect(preActivateLogin.body.errorCode).toBe("ACCOUNT_NOT_ACTIVATED");

    // Doctor sets their own password via single-use invite token
    const activateRes = await request(app)
      .post("/api/auth/accept-invite")
      .send({ token: inviteToken, password: sharedPass });
    expect(activateRes.status).toBe(200);

    // 6. Doctor logs in, searches patient by opaqueId, and cannot read patient without grant
    const docAuth = await loginAs(docEmail, sharedPass);

    const searchRes = await request(app)
      .get("/api/doctors/patients/search")
      .query({ identifier: p1User.patientProfile.opaqueId })
      .set("Cookie", docAuth.cookieHeader);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.patient.patientId).toBe(p1User.patientProfile.id);

    const beforeGrantPatients = await request(app)
      .get("/api/doctors/patients")
      .set("Cookie", docAuth.cookieHeader);
    expect(beforeGrantPatients.status).toBe(200);
    expect(beforeGrantPatients.body.data.patients).toHaveLength(0);

    const deniedPatientRead = await request(app)
      .get(`/api/patients/${p1User.patientProfile.id}`)
      .set("Cookie", docAuth.cookieHeader);
    expect(deniedPatientRead.status).toBe(403);

    // 7. Create an active AccessGrant and confirm doctor can now read Patient 1
    await prisma.accessGrant.create({
      data: {
        patientId: p1User.patientProfile.id,
        doctorId: doctorUser.doctorProfile.id,
        status: AccessGrantStatus.ACTIVE,
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });

    const afterGrantPatients = await request(app)
      .get("/api/doctors/patients")
      .set("Cookie", docAuth.cookieHeader);
    expect(afterGrantPatients.status).toBe(200);
    expect(afterGrantPatients.body.data.patients).toHaveLength(1);

    const allowedPatientRead = await request(app)
      .get(`/api/patients/${p1User.patientProfile.id}`)
      .set("Cookie", docAuth.cookieHeader);
    expect(allowedPatientRead.status).toBe(200);
    expect(allowedPatientRead.body.data.profile.id).toBe(
      p1User.patientProfile.id,
    );

    // 8. Scoped audit logs for Hospital Admin A include DOCTOR_PROVISIONED
    const auditRes = await request(app)
      .get("/api/audit-logs")
      .set("Cookie", adminAAuth.cookieHeader);
    expect(auditRes.status).toBe(200);
    const actions = auditRes.body.data.items.map(
      (item: { action: string }) => item.action,
    );
    expect(actions).toContain("DOCTOR_PROVISIONED");

    // 9. Notification ownership check (Patient 1 cannot mark Patient 2's notification read)
    const notif = await prisma.notification.create({
      data: {
        recipientId: p2User.id,
        type: NotificationType.SYSTEM,
        title: "Security Notice",
        message: "Synthetic test notification",
      },
    });

    const idorNotif = await request(app)
      .patch(`/api/notifications/${notif.id}/read`)
      .set("Cookie", p1Auth.cookieHeader)
      .set("x-csrf-token", p1Auth.csrfToken);
    expect(idorNotif.status).toBe(403);
  });
});
