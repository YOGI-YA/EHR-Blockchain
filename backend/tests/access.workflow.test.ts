import "dotenv/config";
import crypto from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import {
  DoctorVerificationStatus,
  UserRole,
} from "../src/generated/prisma/client.js";
import { blockchainService } from "../src/services/blockchain.service.js";
import { storageProvider } from "../src/services/storage.service.js";
import { hashPassword } from "../src/utils/password.js";

const createdUserIds: string[] = [];
const createdHospitalIds: string[] = [];
const createdStorageKeys: string[] = [];

function syntheticEmail(tag: string): string {
  return `test-p6-${tag}-${crypto.randomUUID()}@synthetic.ehr.local`;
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

describe("Phase 6 Access Management: Requests, Approval, Rejection, Revocation & Chain Sync", () => {
  let docAuth: { cookieHeader: string; csrfToken: string };
  let p1Auth: { cookieHeader: string; csrfToken: string };
  let p2Auth: { cookieHeader: string; csrfToken: string };
  let p1ProfileId: string;
  let doctorProfileId: string;
  let rec1Id: string;
  let rec2Id: string;

  beforeAll(async () => {
    const pass = "StrongPassword@2026";
    const passwordHash = await hashPassword(pass);

    const hospital = await prisma.hospital.create({
      data: {
        name: "Synthetic Access Hospital",
        registrationCode: `REG-P6-${crypto.randomUUID().slice(0, 8)}`,
        address: "55 Consent Way",
        contactEmail: syntheticEmail("hosp"),
        contactPhone: "+91-80-7777-0000",
      },
    });
    createdHospitalIds.push(hospital.id);

    const docEmail = syntheticEmail("doc");
    const docUser = await prisma.user.create({
      data: {
        fullName: "Dr. Kavya Singh",
        email: docEmail,
        passwordHash,
        role: UserRole.DOCTOR,
        doctorProfile: {
          create: {
            hospitalId: hospital.id,
            specialization: "Endocrinology",
            licenseNumber: `LIC-P6-${crypto.randomUUID().slice(0, 8)}`,
            verificationStatus: DoctorVerificationStatus.VERIFIED,
            canUploadRecords: true,
          },
        },
      },
      include: { doctorProfile: true },
    });
    createdUserIds.push(docUser.id);
    doctorProfileId = docUser.doctorProfile!.id;

    const p1Res = await request(app).post("/api/auth/register").send({
      fullName: "Patient Consent Owner",
      email: syntheticEmail("p1"),
      password: pass,
    });
    const p2Res = await request(app).post("/api/auth/register").send({
      fullName: "Patient Stranger",
      email: syntheticEmail("p2"),
      password: pass,
    });
    expect(p1Res.status).toBe(201);
    expect(p2Res.status).toBe(201);
    const p1 = p1Res.body.data.user;
    const p2 = p2Res.body.data.user;
    createdUserIds.push(p1.id, p2.id);
    p1ProfileId = p1.patientProfile.id;

    [docAuth, p1Auth, p2Auth] = await Promise.all([
      loginAs(docEmail, pass),
      loginAs(p1.email, pass),
      loginAs(p2.email, pass),
    ]);

    const [up1, up2] = await Promise.all([
      request(app)
        .post("/api/records")
        .set("Cookie", docAuth.cookieHeader)
        .set("x-csrf-token", docAuth.csrfToken)
        .field("patientId", p1ProfileId)
        .field("title", "Thyroid Panel")
        .field("recordType", "LAB_REPORT")
        .attach("file", Buffer.from("TSH 2.1 mIU/L", "utf8"), {
          filename: "thyroid.txt",
          contentType: "text/plain",
        }),
      request(app)
        .post("/api/records")
        .set("Cookie", docAuth.cookieHeader)
        .set("x-csrf-token", docAuth.csrfToken)
        .field("patientId", p1ProfileId)
        .field("title", "Lipid Profile")
        .field("recordType", "LAB_REPORT")
        .attach("file", Buffer.from("LDL 95 mg/dL", "utf8"), {
          filename: "lipid.txt",
          contentType: "text/plain",
        }),
    ]);

    expect(up1.status).toBe(201);
    expect(up2.status).toBe(201);
    rec1Id = up1.body.data.record.id;
    rec2Id = up2.body.data.record.id;

    const dbRecs = await prisma.medicalRecord.findMany({
      where: { id: { in: [rec1Id, rec2Id] } },
    });
    createdStorageKeys.push(...dbRecs.map((r) => r.storageKey));
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    for (const key of createdStorageKeys) {
      await storageProvider.deleteObject(key).catch(() => undefined);
    }
    if (createdUserIds.length > 0) {
      await prisma.accessRequest.deleteMany({
        where: {
          OR: [
            { patient: { userId: { in: createdUserIds } } },
            { doctor: { userId: { in: createdUserIds } } },
          ],
        },
      });
      await prisma.accessGrant.deleteMany({
        where: {
          OR: [
            { patient: { userId: { in: createdUserIds } } },
            { doctor: { userId: { in: createdUserIds } } },
          ],
        },
      });
      await prisma.medicalRecord.deleteMany({
        where: {
          OR: [
            { uploadedById: { in: createdUserIds } },
            { patient: { userId: { in: createdUserIds } } },
          ],
        },
      });
      await prisma.notification.deleteMany({
        where: { recipientId: { in: createdUserIds } },
      });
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

  it("handles access request -> patient approval -> chain-verified download -> revocation -> denial", async () => {
    const reqRes = await request(app)
      .post("/api/access-requests")
      .set("Cookie", docAuth.cookieHeader)
      .set("x-csrf-token", docAuth.csrfToken)
      .send({
        patientId: p1ProfileId,
        scope: "ALL_RECORDS",
        purpose: "Follow-up endocrinology consultation",
        requestedDurationDays: 14,
      });
    expect(reqRes.status).toBe(201);
    const accessReq = reqRes.body.data.accessRequest;
    expect(accessReq.status).toBe("PENDING");

    // Duplicate pending request blocked (409)
    const dupReq = await request(app)
      .post("/api/access-requests")
      .set("Cookie", docAuth.cookieHeader)
      .set("x-csrf-token", docAuth.csrfToken)
      .send({
        patientId: p1ProfileId,
        scope: "ALL_RECORDS",
        purpose: "Duplicate ask",
      });
    expect(dupReq.status).toBe(409);

    // Stranger patient cannot approve (403)
    const idorApprove = await request(app)
      .patch(`/api/access-requests/${accessReq.id}/approve`)
      .set("Cookie", p2Auth.cookieHeader)
      .set("x-csrf-token", p2Auth.csrfToken)
      .send({});
    expect(idorApprove.status).toBe(403);

    const isConfSpy = vi
      .spyOn(blockchainService, "isConfigured")
      .mockReturnValue(true);
    const grantTx = `0x${"aa".repeat(32)}`;
    const revokeTx = `0x${"bb".repeat(32)}`;
    const grantSpy = vi
      .spyOn(blockchainService, "grantAccess")
      .mockResolvedValue({
        status: "CONFIRMED",
        txHash: grantTx,
        gasUsed: "55000",
      });
    const revokeSpy = vi
      .spyOn(blockchainService, "revokeAccess")
      .mockResolvedValue({
        status: "CONFIRMED",
        txHash: revokeTx,
        gasUsed: "32000",
      });
    const hasAccessSpy = vi
      .spyOn(blockchainService, "hasAccess")
      .mockResolvedValue({ available: true, hasAccess: true });

    const approveRes = await request(app)
      .patch(`/api/access-requests/${accessReq.id}/approve`)
      .set("Cookie", p1Auth.cookieHeader)
      .set("x-csrf-token", p1Auth.csrfToken)
      .send({ decisionNote: "Approved for 7 days", durationDays: 7 });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.grant.status).toBe("ACTIVE");
    expect(approveRes.body.data.grant.blockchainTxHash).toBe(grantTx);
    expect(grantSpy).toHaveBeenCalledTimes(1);

    const grantId = approveRes.body.data.grant.id as string;

    const dlAllowed = await request(app)
      .get(`/api/records/${rec1Id}/download`)
      .set("Cookie", docAuth.cookieHeader);
    expect(dlAllowed.status).toBe(200);
    expect(dlAllowed.text).toBe("TSH 2.1 mIU/L");

    // On-chain denial blocks download even if DB grant exists
    hasAccessSpy.mockResolvedValueOnce({ available: true, hasAccess: false });
    const chainDenied = await request(app)
      .get(`/api/records/${rec1Id}/download`)
      .set("Cookie", docAuth.cookieHeader);
    expect(chainDenied.status).toBe(403);

    // Patient revokes grant -> immediate denial
    const revokeRes = await request(app)
      .delete(`/api/access-grants/${grantId}`)
      .set("Cookie", p1Auth.cookieHeader)
      .set("x-csrf-token", p1Auth.csrfToken);
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.data.grant.status).toBe("REVOKED");
    expect(revokeRes.body.data.grant.revokeTxHash).toBe(revokeTx);
    expect(revokeSpy).toHaveBeenCalledTimes(1);

    const dlAfterRevoke = await request(app)
      .get(`/api/records/${rec1Id}/download`)
      .set("Cookie", docAuth.cookieHeader);
    expect(dlAfterRevoke.status).toBe(403);

    isConfSpy.mockRestore();
  });

  it("enforces SPECIFIC_RECORD direct grants and handles request rejection", async () => {
    const specificGrantRes = await request(app)
      .post("/api/access-grants")
      .set("Cookie", p1Auth.cookieHeader)
      .set("x-csrf-token", p1Auth.csrfToken)
      .send({
        doctorId: doctorProfileId,
        scope: "SPECIFIC_RECORD",
        recordId: rec2Id,
        durationDays: 5,
      });
    expect(specificGrantRes.status).toBe(201);

    const dlRec2 = await request(app)
      .get(`/api/records/${rec2Id}/download`)
      .set("Cookie", docAuth.cookieHeader);
    expect(dlRec2.status).toBe(200);
    expect(dlRec2.text).toBe("LDL 95 mg/dL");

    const dlRec1Blocked = await request(app)
      .get(`/api/records/${rec1Id}/download`)
      .set("Cookie", docAuth.cookieHeader);
    expect(dlRec1Blocked.status).toBe(403);

    const req2Res = await request(app)
      .post("/api/access-requests")
      .set("Cookie", docAuth.cookieHeader)
      .set("x-csrf-token", docAuth.csrfToken)
      .send({
        patientId: p1ProfileId,
        scope: "SPECIFIC_RECORD",
        recordId: rec1Id,
        purpose: "Review prior thyroid labs",
      });
    expect(req2Res.status).toBe(201);

    const rejectRes = await request(app)
      .patch(`/api/access-requests/${req2Res.body.data.accessRequest.id}/reject`)
      .set("Cookie", p1Auth.cookieHeader)
      .set("x-csrf-token", p1Auth.csrfToken)
      .send({ decisionNote: "Not needed right now" });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.accessRequest.status).toBe("REJECTED");
  });
});
