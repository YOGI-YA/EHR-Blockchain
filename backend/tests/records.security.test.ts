import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import {
  AccessGrantStatus,
  DoctorVerificationStatus,
  UserRole,
} from "../src/generated/prisma/client.js";
import { storageProvider } from "../src/services/storage.service.js";
import { computeSha256Hex } from "../src/utils/crypto.js";
import { hashPassword } from "../src/utils/password.js";

const createdUserIds: string[] = [];
const createdHospitalIds: string[] = [];
const createdStorageKeys: string[] = [];

function syntheticEmail(tag: string): string {
  return `test-p4-${tag}-${crypto.randomUUID()}@synthetic.ehr.local`;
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

describe("Phase 4 File Security: Encryption, Upload Validation, RBAC, and Tamper Detection", () => {
  afterAll(async () => {
    for (const key of createdStorageKeys) {
      await storageProvider.deleteObject(key).catch(() => undefined);
    }
    if (createdUserIds.length > 0) {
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

  it("encrypts medical records at rest, enforces download RBAC, and detects file tampering", async () => {
    const pass = "StrongPassword@2026";
    const passwordHash = await hashPassword(pass);

    const hospital = await prisma.hospital.create({
      data: {
        name: "Synthetic Storage Hospital",
        registrationCode: `REG-P4-${crypto.randomUUID().slice(0, 8)}`,
        address: "42 Cipher Lane",
        contactEmail: syntheticEmail("hosp"),
        contactPhone: "+91-80-5555-0000",
      },
    });
    createdHospitalIds.push(hospital.id);

    const adminEmail = syntheticEmail("admin");
    const docAuthorizedEmail = syntheticEmail("doc-ok");
    const docNoUploadEmail = syntheticEmail("doc-no");

    const [adminUser, docOkUser, docNoUser] = await Promise.all([
      prisma.user.create({
        data: {
          fullName: "Hospital Upload Admin",
          email: adminEmail,
          passwordHash,
          role: UserRole.HOSPITAL_ADMIN,
          hospitalAdminProfile: { create: { hospitalId: hospital.id } },
        },
      }),
      prisma.user.create({
        data: {
          fullName: "Dr. Authorized",
          email: docAuthorizedEmail,
          passwordHash,
          role: UserRole.DOCTOR,
          doctorProfile: {
            create: {
              hospitalId: hospital.id,
              specialization: "Pathology",
              licenseNumber: `LIC-OK-${crypto.randomUUID().slice(0, 8)}`,
              verificationStatus: DoctorVerificationStatus.VERIFIED,
              canUploadRecords: true,
            },
          },
        },
        include: { doctorProfile: true },
      }),
      prisma.user.create({
        data: {
          fullName: "Dr. Restricted",
          email: docNoUploadEmail,
          passwordHash,
          role: UserRole.DOCTOR,
          doctorProfile: {
            create: {
              hospitalId: hospital.id,
              specialization: "General",
              licenseNumber: `LIC-NO-${crypto.randomUUID().slice(0, 8)}`,
              verificationStatus: DoctorVerificationStatus.VERIFIED,
              canUploadRecords: false,
            },
          },
        },
      }),
    ]);
    createdUserIds.push(adminUser.id, docOkUser.id, docNoUser.id);

    const p1Res = await request(app).post("/api/auth/register").send({
      fullName: "Patient Record Owner",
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

    const [p1Auth, p2Auth, adminAuth, docOkAuth, docNoAuth] = await Promise.all([
      loginAs(p1.email, pass),
      loginAs(p2.email, pass),
      loginAs(adminEmail, pass),
      loginAs(docAuthorizedEmail, pass),
      loginAs(docNoUploadEmail, pass),
    ]);

    const sampleText =
      "Synthetic Patient Lab Report: Hemoglobin 14.2 g/dL. Confidential EHR Data.";
    const sampleBuffer = Buffer.from(sampleText, "utf8");
    const expectedSha256 = computeSha256Hex(sampleBuffer);

    // 1. Patients and unauthorized doctors cannot upload records
    const patientUploadAttempt = await request(app)
      .post("/api/records")
      .set("Cookie", p1Auth.cookieHeader)
      .set("x-csrf-token", p1Auth.csrfToken)
      .field("patientId", p1.patientProfile.id)
      .field("title", "Forged Patient Upload")
      .field("recordType", "LAB_REPORT")
      .attach("file", sampleBuffer, {
        filename: "report.txt",
        contentType: "text/plain",
      });
    expect(patientUploadAttempt.status).toBe(403);

    const restrictedDocUpload = await request(app)
      .post("/api/records")
      .set("Cookie", docNoAuth.cookieHeader)
      .set("x-csrf-token", docNoAuth.csrfToken)
      .field("patientId", p1.patientProfile.id)
      .field("title", "Unauthorized Upload")
      .field("recordType", "LAB_REPORT")
      .attach("file", sampleBuffer, {
        filename: "report.txt",
        contentType: "text/plain",
      });
    expect(restrictedDocUpload.status).toBe(403);

    // 2. Reject unsupported MIME type and spoofed PDF magic bytes
    const badMime = await request(app)
      .post("/api/records")
      .set("Cookie", docOkAuth.cookieHeader)
      .set("x-csrf-token", docOkAuth.csrfToken)
      .field("patientId", p1.patientProfile.id)
      .field("title", "Bad File")
      .field("recordType", "GENERAL")
      .attach("file", Buffer.from("MZ9000"), {
        filename: "malware.exe",
        contentType: "application/x-msdownload",
      });
    expect(badMime.status).toBe(400);

    const spoofedPdf = await request(app)
      .post("/api/records")
      .set("Cookie", docOkAuth.cookieHeader)
      .set("x-csrf-token", docOkAuth.csrfToken)
      .field("patientId", p1.patientProfile.id)
      .field("title", "Spoofed PDF")
      .field("recordType", "LAB_REPORT")
      .attach("file", Buffer.from("NOT_A_REAL_PDF"), {
        filename: "fake.pdf",
        contentType: "application/pdf",
      });
    expect(spoofedPdf.status).toBe(400);
    expect(spoofedPdf.body.errorCode).toBe("INVALID_FILE_CONTENT");

    // 3. Authorized doctor uploads valid medical record
    const uploadRes = await request(app)
      .post("/api/records")
      .set("Cookie", docOkAuth.cookieHeader)
      .set("x-csrf-token", docOkAuth.csrfToken)
      .field("patientId", p1.patientProfile.id)
      .field("title", "Complete Blood Count")
      .field("recordType", "LAB_REPORT")
      .attach("file", sampleBuffer, {
        filename: "cbc-report.txt",
        contentType: "text/plain",
      });

    expect(uploadRes.status).toBe(201);
    const record = uploadRes.body.data.record;
    expect(record.sha256Hash).toBe(expectedSha256);
    expect(record.status).toBe("PENDING_CHAIN");
    expect(record.storageKey).toBeUndefined();
    expect(record.encryptionIv).toBeUndefined();
    expect(record.encryptionAuthTag).toBeUndefined();

    // Verify stored file on disk is encrypted (does not contain plaintext)
    const dbRecord = await prisma.medicalRecord.findUnique({
      where: { id: record.id },
    });
    expect(dbRecord).not.toBeNull();
    createdStorageKeys.push(dbRecord!.storageKey);

    const encryptedBytes = await storageProvider.getEncryptedObject(
      dbRecord!.storageKey,
    );
    expect(encryptedBytes.toString("utf8")).not.toContain("Hemoglobin");

    // 4. Access checks: Stranger patient and Hospital Admin cannot download content
    const strangerGet = await request(app)
      .get(`/api/records/${record.id}`)
      .set("Cookie", p2Auth.cookieHeader);
    expect(strangerGet.status).toBe(403);

    const adminList = await request(app)
      .get("/api/records")
      .set("Cookie", adminAuth.cookieHeader);
    expect(adminList.status).toBe(200);
    expect(adminList.body.data.items.some((r: { id: string }) => r.id === record.id)).toBe(true);

    const adminDownload = await request(app)
      .get(`/api/records/${record.id}/download`)
      .set("Cookie", adminAuth.cookieHeader);
    expect(adminDownload.status).toBe(403);

    // Doctor without AccessGrant cannot view/download
    const docNoGrantDownload = await request(app)
      .get(`/api/records/${record.id}/download`)
      .set("Cookie", docOkAuth.cookieHeader);
    expect(docNoGrantDownload.status).toBe(403);

    // 5. Patient owner downloads decrypted record and checks integrity status
    const verifyPending = await request(app)
      .get(`/api/records/${record.id}/verify`)
      .set("Cookie", p1Auth.cookieHeader);
    expect(verifyPending.status).toBe(200);
    expect(verifyPending.body.data.verification.localHashMatches).toBe(true);
    expect(verifyPending.body.data.verification.blockchainAnchored).toBe(false);
    expect(verifyPending.body.data.verification.integrityStatus).toBe(
      "VERIFICATION_UNAVAILABLE",
    );

    const p1Download = await request(app)
      .get(`/api/records/${record.id}/download`)
      .set("Cookie", p1Auth.cookieHeader);
    expect(p1Download.status).toBe(200);
    expect(p1Download.headers["x-content-sha256"]).toBe(expectedSha256);
    expect(p1Download.text).toBe(sampleText);

    // Doctor WITH active grant can download
    await prisma.accessGrant.create({
      data: {
        patientId: p1.patientProfile.id,
        doctorId: docOkUser.doctorProfile!.id,
        status: AccessGrantStatus.ACTIVE,
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });
    const docWithGrantDownload = await request(app)
      .get(`/api/records/${record.id}/download`)
      .set("Cookie", docOkAuth.cookieHeader);
    expect(docWithGrantDownload.status).toBe(200);
    expect(docWithGrantDownload.text).toBe(sampleText);

    // 6. Tamper with encrypted file on disk and confirm integrity failure is caught
    const tampered = Buffer.from(encryptedBytes);
    tampered[0] = tampered[0] ^ 0xff;
    await storageProvider.putEncryptedObject(tampered, dbRecord!.storageKey);

    const verifyTampered = await request(app)
      .get(`/api/records/${record.id}/verify`)
      .set("Cookie", p1Auth.cookieHeader);
    expect(verifyTampered.status).toBe(200);
    expect(verifyTampered.body.data.verification.localHashMatches).toBe(false);
    expect(verifyTampered.body.data.verification.integrityStatus).toBe(
      "VERIFICATION_FAILED",
    );

    const downloadTampered = await request(app)
      .get(`/api/records/${record.id}/download`)
      .set("Cookie", p1Auth.cookieHeader);
    expect(downloadTampered.status).toBe(422);
    expect(downloadTampered.body.errorCode).toBe("INTEGRITY_VERIFICATION_FAILED");

    // Ensure storage directory exists cleanly
    await expect(fs.stat("storage")).resolves.toBeDefined();
  });
});
