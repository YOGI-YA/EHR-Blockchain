import "dotenv/config";
import crypto from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it, vi } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import {
  DoctorVerificationStatus,
  UserRole,
} from "../src/generated/prisma/client.js";
import {
  blockchainService,
  sha256HexToBytes32,
  toOpaqueBytes32,
} from "../src/services/blockchain.service.js";
import { storageProvider } from "../src/services/storage.service.js";
import { hashPassword } from "../src/utils/password.js";

const createdUserIds: string[] = [];
const createdHospitalIds: string[] = [];
const createdStorageKeys: string[] = [];

function syntheticEmail(tag: string): string {
  return `test-p5-${tag}-${crypto.randomUUID()}@synthetic.ehr.local`;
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

describe("Phase 5 Blockchain Anchoring, Verification & Reconciliation", () => {
  afterAll(async () => {
    vi.restoreAllMocks();
    for (const key of createdStorageKeys) {
      await storageProvider.deleteObject(key).catch(() => undefined);
    }
    if (createdUserIds.length > 0) {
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

  it("produces deterministic zero-PII opaque bytes32 identifiers", () => {
    const refA = toOpaqueBytes32("patient", "uuid-1");
    const refB = toOpaqueBytes32("patient", "uuid-1");
    const refC = toOpaqueBytes32("doctor", "uuid-1");
    expect(refA).toMatch(/^0x[a-f0-9]{64}$/);
    expect(refA).toBe(refB);
    expect(refA).not.toBe(refC);
    expect(sha256HexToBytes32("a".repeat(64))).toBe(`0x${"a".repeat(64)}`);
  });

  it("anchors uploaded record on chain, verifies VERIFIED/UNAVAILABLE/FAILED states, and retries CHAIN_FAILED idempotently", async () => {
    const pass = "StrongPassword@2026";
    const passwordHash = await hashPassword(pass);

    const hospital = await prisma.hospital.create({
      data: {
        name: "Synthetic Chain Hospital",
        registrationCode: `REG-P5-${crypto.randomUUID().slice(0, 8)}`,
        address: "100 Ledger Blvd",
        contactEmail: syntheticEmail("hosp"),
        contactPhone: "+91-80-6666-0000",
      },
    });
    createdHospitalIds.push(hospital.id);

    const docEmail = syntheticEmail("doc");
    const docUser = await prisma.user.create({
      data: {
        fullName: "Dr. Chain Uploader",
        email: docEmail,
        passwordHash,
        role: UserRole.DOCTOR,
        doctorProfile: {
          create: {
            hospitalId: hospital.id,
            specialization: "Radiology",
            licenseNumber: `LIC-P5-${crypto.randomUUID().slice(0, 8)}`,
            verificationStatus: DoctorVerificationStatus.VERIFIED,
            canUploadRecords: true,
          },
        },
      },
    });
    createdUserIds.push(docUser.id);

    const pRes = await request(app).post("/api/auth/register").send({
      fullName: "Patient Chain Owner",
      email: syntheticEmail("patient"),
      password: pass,
    });
    expect(pRes.status).toBe(201);
    const patient = pRes.body.data.user;
    createdUserIds.push(patient.id);

    const [docAuth, patientAuth] = await Promise.all([
      loginAs(docEmail, pass),
      loginAs(patient.email, pass),
    ]);

    const fileBytes = Buffer.from(
      "Synthetic MRI Metadata Report for Blockchain Anchoring",
      "utf8",
    );

    // Case 1: Blockchain transaction fails during upload -> DB marks CHAIN_FAILED (not ACTIVE)
    const isConfSpy = vi
      .spyOn(blockchainService, "isConfigured")
      .mockReturnValue(true);
    const regSpy = vi
      .spyOn(blockchainService, "registerRecord")
      .mockResolvedValueOnce({
        status: "FAILED",
        reason: "Simulated RPC timeout",
      });

    const failedUpload = await request(app)
      .post("/api/records")
      .set("Cookie", docAuth.cookieHeader)
      .set("x-csrf-token", docAuth.csrfToken)
      .field("patientId", patient.patientProfile.id)
      .field("title", "MRI Scan Summary")
      .field("recordType", "IMAGING")
      .attach("file", fileBytes, {
        filename: "mri-summary.txt",
        contentType: "text/plain",
      });

    expect(failedUpload.status).toBe(201);
    const record = failedUpload.body.data.record;
    expect(record.status).toBe("CHAIN_FAILED");
    expect(record.blockchainTxHash).toBeNull();

    const dbRec = await prisma.medicalRecord.findUnique({
      where: { id: record.id },
    });
    createdStorageKeys.push(dbRec!.storageKey);

    const verifyUnanchored = await request(app)
      .get(`/api/records/${record.id}/verify`)
      .set("Cookie", patientAuth.cookieHeader);
    expect(verifyUnanchored.status).toBe(200);
    expect(verifyUnanchored.body.data.verification.integrityStatus).toBe(
      "VERIFICATION_UNAVAILABLE",
    );

    // Case 2: Retry anchoring succeeds -> status becomes ACTIVE with txHash
    const fakeTxHash = `0x${"12ab".repeat(16)}`;
    regSpy.mockResolvedValueOnce({
      status: "CONFIRMED",
      txHash: fakeTxHash,
      gasUsed: "95000",
    });

    const anchorRes = await request(app)
      .post(`/api/records/${record.id}/anchor`)
      .set("Cookie", docAuth.cookieHeader)
      .set("x-csrf-token", docAuth.csrfToken);
    expect(anchorRes.status).toBe(200);
    expect(anchorRes.body.data.record.status).toBe("ACTIVE");
    expect(anchorRes.body.data.record.blockchainTxHash).toBe(fakeTxHash);

    // Idempotent retry does not call registerRecord again
    const callsBeforeIdempotent = regSpy.mock.calls.length;
    const idempotentRes = await request(app)
      .post(`/api/records/${record.id}/anchor`)
      .set("Cookie", docAuth.cookieHeader)
      .set("x-csrf-token", docAuth.csrfToken);
    expect(idempotentRes.status).toBe(200);
    expect(regSpy.mock.calls.length).toBe(callsBeforeIdempotent);

    // Case 3: Verify succeeds when on-chain hash matches -> VERIFIED
    const verifySpy = vi
      .spyOn(blockchainService, "verifyRecord")
      .mockResolvedValueOnce({
        status: "CHECKED",
        exists: true,
        hashMatches: true,
        onChainHash: sha256HexToBytes32(record.sha256Hash),
      });

    const verifiedRes = await request(app)
      .get(`/api/records/${record.id}/verify`)
      .set("Cookie", patientAuth.cookieHeader);
    expect(verifiedRes.status).toBe(200);
    expect(verifiedRes.body.data.verification.integrityStatus).toBe("VERIFIED");
    expect(verifiedRes.body.data.verification.blockchainVerified).toBe(true);

    // Case 4: Blockchain RPC unavailable -> VERIFICATION_UNAVAILABLE (never VERIFIED)
    verifySpy.mockResolvedValueOnce({
      status: "UNAVAILABLE",
      reason: "RPC offline",
    });
    const rpcDownRes = await request(app)
      .get(`/api/records/${record.id}/verify`)
      .set("Cookie", patientAuth.cookieHeader);
    expect(rpcDownRes.status).toBe(200);
    expect(rpcDownRes.body.data.verification.integrityStatus).toBe(
      "VERIFICATION_UNAVAILABLE",
    );

    // Case 5: On-chain hash mismatch -> VERIFICATION_FAILED and download blocked (422)
    verifySpy.mockResolvedValue({
      status: "CHECKED",
      exists: true,
      hashMatches: false,
      onChainHash: `0x${"ff".repeat(32)}`,
    });
    const mismatchVerify = await request(app)
      .get(`/api/records/${record.id}/verify`)
      .set("Cookie", patientAuth.cookieHeader);
    expect(mismatchVerify.status).toBe(200);
    expect(mismatchVerify.body.data.verification.integrityStatus).toBe(
      "VERIFICATION_FAILED",
    );

    const mismatchDownload = await request(app)
      .get(`/api/records/${record.id}/download`)
      .set("Cookie", patientAuth.cookieHeader);
    expect(mismatchDownload.status).toBe(422);
    expect(mismatchDownload.body.errorCode).toBe("INTEGRITY_VERIFICATION_FAILED");

    isConfSpy.mockRestore();
  });
});
