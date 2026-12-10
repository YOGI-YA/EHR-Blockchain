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
  KuboIpfsStorage,
  PinataIpfsStorage,
} from "../src/services/storage.service.js";
import { hashPassword } from "../src/utils/password.js";

const createdUserIds: string[] = [];
const createdHospitalIds: string[] = [];

function syntheticEmail(tag: string): string {
  return `test-ipfs-${tag}-${crypto.randomUUID()}@synthetic.ehr.local`;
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

describe("Encrypted IPFS Storage Integration (Kubo & Pinata)", () => {
  afterAll(async () => {
    vi.restoreAllMocks();
    delete process.env.STORAGE_DRIVER;
    delete process.env.IPFS_PROVIDER;
    delete process.env.PINATA_JWT;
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

  it("uploads AES-256-GCM ciphertext only to Kubo IPFS, stores CID, and decrypts on download", async () => {
    const pass = "StrongPassword@2026";
    const passwordHash = await hashPassword(pass);

    const hospital = await prisma.hospital.create({
      data: {
        name: "Synthetic IPFS Hospital",
        registrationCode: `REG-IPFS-${crypto.randomUUID().slice(0, 8)}`,
        address: "1 Distributed Ave",
        contactEmail: syntheticEmail("hosp"),
        contactPhone: "+91-80-9999-1111",
      },
    });
    createdHospitalIds.push(hospital.id);

    const docEmail = syntheticEmail("doc");
    const docUser = await prisma.user.create({
      data: {
        fullName: "Dr. IPFS Clinician",
        email: docEmail,
        passwordHash,
        role: UserRole.DOCTOR,
        activatedAt: new Date(),
        doctorProfile: {
          create: {
            hospitalId: hospital.id,
            specialization: "Pulmonology",
            licenseNumber: `LIC-IPFS-${crypto.randomUUID().slice(0, 8)}`,
            verificationStatus: DoctorVerificationStatus.VERIFIED,
            canUploadRecords: true,
          },
        },
      },
    });
    createdUserIds.push(docUser.id);

    const pRes = await request(app).post("/api/auth/register").send({
      fullName: "IPFS Patient",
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

    const ipfsBlobStore = new Map<string, Buffer>();
    const fakeCid = "QmY8SiN6xN8n7K6xY2fW4P2gH7cR3V5B9sT1qZ8wX4kM9N";
    const secretText = "CONFIDENTIAL_PULMONARY_DIAGNOSIS_NO_PLAINTEXT_ON_IPFS";

    const origFetch = globalThis.fetch;
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input, init) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.includes("/api/v0/add")) {
          const form = init?.body as FormData;
          const file = form.get("file") as Blob;
          const uploadedBytes = Buffer.from(await file.arrayBuffer());
          // Verify plaintext never touches IPFS
          expect(uploadedBytes.toString("utf8")).not.toContain(
            "CONFIDENTIAL_PULMONARY_DIAGNOSIS",
          );
          ipfsBlobStore.set(fakeCid, uploadedBytes);
          return new Response(JSON.stringify({ Hash: fakeCid }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes(`/api/v0/cat?arg=${fakeCid}`)) {
          const blob = ipfsBlobStore.get(fakeCid);
          if (!blob) return new Response("Not found", { status: 404 });
          return new Response(new Uint8Array(blob), { status: 200 });
        }
        if (url.includes(`/api/v0/pin/rm?arg=${fakeCid}`)) {
          ipfsBlobStore.delete(fakeCid);
          return new Response(JSON.stringify({ Pins: [fakeCid] }), {
            status: 200,
          });
        }
        return origFetch(input, init);
      });

    process.env.STORAGE_DRIVER = "ipfs";
    process.env.IPFS_PROVIDER = "kubo";

    try {
      const uploadRes = await request(app)
        .post("/api/records")
        .set("Cookie", docAuth.cookieHeader)
        .set("x-csrf-token", docAuth.csrfToken)
        .field("patientId", patient.patientProfile.id)
        .field("title", "Spirometry Report")
        .field("recordType", "LAB_REPORT")
        .attach("file", Buffer.from(secretText, "utf8"), {
          filename: "spirometry.txt",
          contentType: "text/plain",
        });

      expect(uploadRes.status).toBe(201);
      const record = uploadRes.body.data.record;
      expect(record.storageProvider).toBe("IPFS_KUBO");
      expect(record.ipfsCid).toBe(fakeCid);

      const verifyRes = await request(app)
        .get(`/api/records/${record.id}/verify`)
        .set("Cookie", patientAuth.cookieHeader);
      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.data.verification.storageProvider).toBe(
        "IPFS_KUBO",
      );
      expect(verifyRes.body.data.verification.ipfsCid).toBe(fakeCid);
      expect(verifyRes.body.data.verification.localHashMatches).toBe(true);

      const downloadRes = await request(app)
        .get(`/api/records/${record.id}/download`)
        .set("Cookie", patientAuth.cookieHeader);
      expect(downloadRes.status).toBe(200);
      expect(downloadRes.text).toBe(secretText);
    } finally {
      fetchSpy.mockRestore();
      delete process.env.STORAGE_DRIVER;
      delete process.env.IPFS_PROVIDER;
    }
  });

  it("supports Pinata IPFS pinning, gateway read, unpin, and rejects invalid CIDs", async () => {
    process.env.IPFS_PROVIDER = "pinata";
    process.env.PINATA_JWT = "synthetic-pinata-jwt";
    const fakeCid = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi";
    const stored = new Map<string, Buffer>();

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input, init) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.includes("pinFileToIPFS")) {
          const form = init?.body as FormData;
          const file = form.get("file") as Blob;
          stored.set(fakeCid, Buffer.from(await file.arrayBuffer()));
          return new Response(JSON.stringify({ IpfsHash: fakeCid }), {
            status: 200,
          });
        }
        if (url.includes(`/pinning/unpin/${fakeCid}`) && init?.method === "DELETE") {
          stored.delete(fakeCid);
          return new Response("OK", { status: 200 });
        }
        if (url.endsWith(`/${fakeCid}`) && init?.method === "GET") {
          return new Response(new Uint8Array(stored.get(fakeCid)!), {
            status: 200,
          });
        }
        return new Response("Unexpected URL", { status: 500 });
      });

    try {
      const pinata = new PinataIpfsStorage();
      const ciphertext = Buffer.from("encrypted-bytes-only");
      const putRes = await pinata.putEncryptedObject(ciphertext);
      expect(putRes).toEqual({
        storageKey: fakeCid,
        provider: "IPFS_PINATA",
        ipfsCid: fakeCid,
      });

      const fetched = await pinata.getEncryptedObject(fakeCid);
      expect(fetched.equals(ciphertext)).toBe(true);

      await pinata.deleteObject(fakeCid);
      expect(stored.has(fakeCid)).toBe(false);

      const kubo = new KuboIpfsStorage();
      await expect(kubo.getEncryptedObject("../etc/passwd")).rejects.toThrow(
        "Invalid IPFS CID format",
      );
      await expect(pinata.getEncryptedObject("invalid-cid")).rejects.toThrow(
        "Invalid IPFS CID format",
      );
    } finally {
      fetchSpy.mockRestore();
      delete process.env.IPFS_PROVIDER;
      delete process.env.PINATA_JWT;
    }
  });
});
