import crypto from "node:crypto";
import path from "node:path";
import {
  AccessScope,
  DoctorVerificationStatus,
  HospitalVerificationStatus,
  RecordStatus,
  UserRole,
  type Prisma,
} from "../generated/prisma/client.js";
import { verifyFileMagicBytes } from "../middleware/upload.middleware.js";
import {
  createMedicalRecordWithAudit,
  findActiveDoctorGrantForRecord,
  findMedicalRecordWithSecretsById,
  findPatientTargetById,
  listActiveDoctorGrants,
  queryMedicalRecords,
  updateRecordBlockchainResult,
} from "../repositories/record.repository.js";
import { createAuditLogEntry } from "../repositories/user.repository.js";
import type { AuthenticatedUser } from "../types/express.d.ts";
import { ApiError } from "../utils/ApiError.js";
import {
  computeSha256Hex,
  decryptBufferAes256Gcm,
  encryptBufferAes256Gcm,
  generateOpaqueBytes32Hex,
} from "../utils/crypto.js";
import { blockchainService } from "./blockchain.service.js";
import { storageProvider } from "./storage.service.js";

export type IntegrityStatus =
  | "VERIFIED"
  | "VERIFICATION_FAILED"
  | "VERIFICATION_UNAVAILABLE";

function sanitizeFileName(rawName: string): string {
  const base = path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, "_");
  return base.slice(0, 120) || "medical-record";
}

function resolveUploaderHospitalId(requester: AuthenticatedUser): string {
  if (requester.role === UserRole.HOSPITAL_ADMIN) {
    if (!requester.hospitalAdminProfile) {
      throw new ApiError(403, "Hospital admin profile required", "FORBIDDEN");
    }
    if (
      requester.hospitalAdminProfile.hospital.verificationStatus !==
      HospitalVerificationStatus.VERIFIED
    ) {
      throw new ApiError(
        403,
        "Hospital must be verified before uploading medical records",
        "HOSPITAL_NOT_VERIFIED",
      );
    }
    return requester.hospitalAdminProfile.hospitalId;
  }

  if (requester.role === UserRole.DOCTOR) {
    if (!requester.doctorProfile) {
      throw new ApiError(403, "Doctor profile required", "FORBIDDEN");
    }
    if (
      requester.doctorProfile.hospital.verificationStatus !==
      HospitalVerificationStatus.VERIFIED
    ) {
      throw new ApiError(
        403,
        "Your hospital must be verified before uploading medical records",
        "HOSPITAL_NOT_VERIFIED",
      );
    }
    if (
      requester.doctorProfile.verificationStatus !==
        DoctorVerificationStatus.VERIFIED ||
      !requester.doctorProfile.canUploadRecords
    ) {
      throw new ApiError(
        403,
        "You are not authorized by your hospital to upload medical records",
        "UPLOAD_NOT_AUTHORIZED",
      );
    }
    return requester.doctorProfile.hospitalId;
  }

  throw new ApiError(
    403,
    "Only authorized hospital staff or doctors may upload medical records",
    "FORBIDDEN",
  );
}

async function assertRecordAccess(
  record: NonNullable<
    Awaited<ReturnType<typeof findMedicalRecordWithSecretsById>>
  >,
  requester: AuthenticatedUser,
  mode: "METADATA" | "CONTENT",
): Promise<void> {
  if (requester.role === UserRole.PATIENT) {
    if (requester.patientProfile?.id !== record.patientId) {
      throw new ApiError(
        403,
        "You do not have permission to access this medical record",
        "FORBIDDEN",
      );
    }
    return;
  }

  if (requester.role === UserRole.DOCTOR) {
    if (!requester.doctorProfile) {
      throw new ApiError(403, "Doctor profile required", "FORBIDDEN");
    }
    const grant = await findActiveDoctorGrantForRecord(
      requester.doctorProfile.id,
      record.patientId,
      record.id,
    );
    if (!grant) {
      throw new ApiError(
        403,
        "No active patient access grant covers this record",
        "ACCESS_DENIED",
      );
    }
    if (blockchainService.isConfigured() && grant.blockchainTxHash) {
      const chainPerm = await blockchainService.hasAccess({
        patientOpaqueId: record.patient.opaqueId,
        doctorId: requester.doctorProfile.id,
        blockchainRecordId: record.blockchainRecordId,
      });
      if (chainPerm.available && !chainPerm.hasAccess) {
        throw new ApiError(
          403,
          "On-chain access permission is inactive or expired",
          "ACCESS_DENIED",
        );
      }
    }
    return;
  }

  if (requester.role === UserRole.HOSPITAL_ADMIN) {
    const isOwnHospital =
      requester.hospitalAdminProfile?.hospitalId === record.hospitalId;
    if (!isOwnHospital || mode === "CONTENT") {
      throw new ApiError(
        403,
        "Hospital administrators cannot decrypt or download patient medical documents",
        "FORBIDDEN",
      );
    }
    return;
  }

  throw new ApiError(403, "Forbidden", "FORBIDDEN");
}

function stripSecretsFromRecord(
  record: NonNullable<
    Awaited<ReturnType<typeof findMedicalRecordWithSecretsById>>
  >,
) {
  const {
    storageKey: _s,
    encryptionIv: _iv,
    encryptionAuthTag: _tag,
    ...safeRecord
  } = record;
  return safeRecord;
}

async function anchorRecordSafely(params: {
  recordId: string;
  blockchainRecordId: string;
  sha256Hash: string;
  patientOpaqueId: string;
  hospitalId: string;
  actorId: string;
}) {
  const result = await blockchainService.registerRecord({
    blockchainRecordId: params.blockchainRecordId,
    sha256Hash: params.sha256Hash,
    patientOpaqueId: params.patientOpaqueId,
    hospitalId: params.hospitalId,
  });

  if (result.status === "CONFIRMED") {
    return updateRecordBlockchainResult({
      recordId: params.recordId,
      actorId: params.actorId,
      hospitalId: params.hospitalId,
      status: RecordStatus.ACTIVE,
      blockchainTxHash: result.txHash,
      action: "RECORD_BLOCKCHAIN_ANCHORED",
      metadata: {
        blockchainRecordId: params.blockchainRecordId,
        gasUsed: result.gasUsed,
      },
    });
  }

  if (result.status === "FAILED") {
    return updateRecordBlockchainResult({
      recordId: params.recordId,
      actorId: params.actorId,
      hospitalId: params.hospitalId,
      status: RecordStatus.CHAIN_FAILED,
      action: "RECORD_BLOCKCHAIN_FAILED",
      metadata: {
        reason: result.reason,
      },
    });
  }

  return null;
}

export async function uploadMedicalRecord(options: {
  requester: AuthenticatedUser;
  patientId: string;
  title: string;
  recordType: string;
  file: Express.Multer.File;
}) {
  const hospitalId = resolveUploaderHospitalId(options.requester);

  if (!verifyFileMagicBytes(options.file.buffer, options.file.mimetype)) {
    throw new ApiError(
      400,
      "File content does not match its declared MIME type",
      "INVALID_FILE_CONTENT",
    );
  }

  const patient = await findPatientTargetById(options.patientId);
  if (!patient) {
    throw new ApiError(404, "Target patient not found", "PATIENT_NOT_FOUND");
  }

  // Generate SHA-256 hash of plaintext BEFORE encryption and off-chain persistence.
  const sha256Hash = computeSha256Hex(options.file.buffer);
  const { ciphertext, ivHex, authTagHex } = encryptBufferAes256Gcm(
    options.file.buffer,
  );
  const blockchainRecordId = generateOpaqueBytes32Hex();

  const stored = await storageProvider.putEncryptedObject(ciphertext);

  let record;
  try {
    record = await createMedicalRecordWithAudit({
      patientId: patient.id,
      patientUserId: patient.userId,
      hospitalId,
      uploadedById: options.requester.id,
      title: options.title,
      recordType: options.recordType,
      originalFileName: sanitizeFileName(options.file.originalname),
      mimeType: options.file.mimetype,
      fileSizeBytes: options.file.size,
      storageProvider: stored.provider,
      storageKey: stored.storageKey,
      ipfsCid: stored.ipfsCid,
      encryptionIv: ivHex,
      encryptionAuthTag: authTagHex,
      sha256Hash,
      blockchainRecordId,
    });
  } catch (error) {
    await storageProvider
      .deleteObject(stored.storageKey, stored.provider)
      .catch(() => undefined);
    throw error;
  }

  if (blockchainService.isConfigured()) {
    const updated = await anchorRecordSafely({
      recordId: record.id,
      blockchainRecordId: record.blockchainRecordId,
      sha256Hash: record.sha256Hash,
      patientOpaqueId: patient.opaqueId,
      hospitalId,
      actorId: options.requester.id,
    });
    if (updated) {
      return updated;
    }
  }

  return record;
}

export async function retryRecordAnchoring(
  recordId: string,
  requester: AuthenticatedUser,
) {
  const hospitalId = resolveUploaderHospitalId(requester);
  const record = await findMedicalRecordWithSecretsById(recordId);
  if (!record) {
    throw new ApiError(404, "Medical record not found", "RECORD_NOT_FOUND");
  }

  if (record.hospitalId !== hospitalId) {
    throw new ApiError(
      403,
      "You can only anchor records belonging to your hospital",
      "FORBIDDEN",
    );
  }

  if (record.status === RecordStatus.ACTIVE && record.blockchainTxHash) {
    return stripSecretsFromRecord(record);
  }

  if (!blockchainService.isConfigured()) {
    throw new ApiError(
      503,
      "Blockchain service is currently unavailable or unconfigured",
      "BLOCKCHAIN_UNAVAILABLE",
    );
  }

  const updated = await anchorRecordSafely({
    recordId: record.id,
    blockchainRecordId: record.blockchainRecordId,
    sha256Hash: record.sha256Hash,
    patientOpaqueId: record.patient.opaqueId,
    hospitalId: record.hospitalId,
    actorId: requester.id,
  });

  if (!updated || updated.status !== RecordStatus.ACTIVE) {
    throw new ApiError(
      502,
      "Blockchain anchoring transaction failed; record remains unanchored",
      "BLOCKCHAIN_ANCHOR_FAILED",
    );
  }

  return updated;
}

export async function listAuthorizedRecords(
  requester: AuthenticatedUser,
  filters: {
    page: number;
    limit: number;
    patientId?: string;
    recordType?: string;
  },
) {
  const baseFilter: Prisma.MedicalRecordWhereInput = {
    ...(filters.recordType ? { recordType: filters.recordType } : {}),
    ...(filters.patientId ? { patientId: filters.patientId } : {}),
  };

  if (requester.role === UserRole.PATIENT) {
    if (!requester.patientProfile) {
      throw new ApiError(403, "Patient profile required", "FORBIDDEN");
    }
    return queryMedicalRecords({
      where: {
        AND: [baseFilter, { patientId: requester.patientProfile.id }],
      },
      page: filters.page,
      limit: filters.limit,
    });
  }

  if (requester.role === UserRole.DOCTOR) {
    if (!requester.doctorProfile) {
      throw new ApiError(403, "Doctor profile required", "FORBIDDEN");
    }
    const grants = await listActiveDoctorGrants(requester.doctorProfile.id);
    if (grants.length === 0) {
      return {
        items: [],
        pagination: {
          page: filters.page,
          limit: filters.limit,
          total: 0,
          totalPages: 1,
        },
      };
    }

    const grantConditions: Prisma.MedicalRecordWhereInput[] = grants.map((g) =>
      g.scope === AccessScope.ALL_RECORDS
        ? { patientId: g.patientId }
        : { id: g.recordId ?? "__none__" },
    );

    return queryMedicalRecords({
      where: {
        AND: [baseFilter, { OR: grantConditions }],
      },
      page: filters.page,
      limit: filters.limit,
    });
  }

  if (requester.role === UserRole.HOSPITAL_ADMIN) {
    if (!requester.hospitalAdminProfile) {
      throw new ApiError(403, "Hospital admin profile required", "FORBIDDEN");
    }
    return queryMedicalRecords({
      where: {
        AND: [
          baseFilter,
          { hospitalId: requester.hospitalAdminProfile.hospitalId },
        ],
      },
      page: filters.page,
      limit: filters.limit,
    });
  }

  throw new ApiError(403, "Forbidden", "FORBIDDEN");
}

export async function getAuthorizedRecordMetadata(
  recordId: string,
  requester: AuthenticatedUser,
) {
  const record = await findMedicalRecordWithSecretsById(recordId);
  if (!record) {
    throw new ApiError(404, "Medical record not found", "RECORD_NOT_FOUND");
  }

  await assertRecordAccess(record, requester, "METADATA");
  return stripSecretsFromRecord(record);
}

export async function verifyRecordIntegrity(
  recordId: string,
  requester: AuthenticatedUser,
) {
  const record = await findMedicalRecordWithSecretsById(recordId);
  if (!record) {
    throw new ApiError(404, "Medical record not found", "RECORD_NOT_FOUND");
  }

  await assertRecordAccess(record, requester, "METADATA");

  let localHashMatches = false;
  let computedSha256: string | null = null;
  let decryptionError = false;

  try {
    const ciphertext = await storageProvider.getEncryptedObject(
      record.storageKey,
      record.storageProvider,
    );
    const plaintext = decryptBufferAes256Gcm(
      ciphertext,
      record.encryptionIv,
      record.encryptionAuthTag,
    );
    computedSha256 = computeSha256Hex(plaintext);
    localHashMatches = computedSha256 === record.sha256Hash;
  } catch {
    decryptionError = true;
    localHashMatches = false;
  }

  const blockchainAnchoredInDb =
    record.status === RecordStatus.ACTIVE && record.blockchainTxHash !== null;

  let integrityStatus: IntegrityStatus;
  let blockchainVerified = false;
  let reason: string;

  if (decryptionError || !localHashMatches || !computedSha256) {
    integrityStatus = "VERIFICATION_FAILED";
    reason = decryptionError
      ? "Encrypted document authentication failed or file is missing/corrupted"
      : "Recomputed SHA-256 hash does not match registered record hash";
  } else if (!blockchainAnchoredInDb) {
    integrityStatus = "VERIFICATION_UNAVAILABLE";
    reason =
      "Local encrypted file matches registered SHA-256 hash, but blockchain anchor is unavailable or pending";
  } else {
    const chainResult = await blockchainService.verifyRecord(
      record.blockchainRecordId,
      computedSha256,
    );
    if (chainResult.status === "UNAVAILABLE") {
      integrityStatus = "VERIFICATION_UNAVAILABLE";
      reason = `Local hash matches, but blockchain verification is unavailable: ${chainResult.reason}`;
    } else if (!chainResult.exists || !chainResult.hashMatches) {
      integrityStatus = "VERIFICATION_FAILED";
      reason = "On-chain registered hash does not match decrypted file hash";
    } else {
      integrityStatus = "VERIFIED";
      blockchainVerified = true;
      reason =
        "Document SHA-256 hash matches both stored metadata and on-chain EHRRegistry";
    }
  }

  await createAuditLogEntry({
    actorId: requester.id,
    action: "RECORD_VERIFIED",
    resourceType: "MEDICAL_RECORD",
    resourceId: record.id,
  });

  return {
    recordId: record.id,
    storageProvider: record.storageProvider,
    ipfsCid: record.ipfsCid,
    blockchainRecordId: record.blockchainRecordId,
    blockchainTxHash: record.blockchainTxHash,
    registeredSha256: record.sha256Hash,
    computedSha256,
    localHashMatches,
    blockchainAnchored: blockchainAnchoredInDb,
    blockchainVerified,
    integrityStatus,
    reason,
    verifiedAt: new Date().toISOString(),
  };
}

export async function downloadAuthorizedRecord(
  recordId: string,
  requester: AuthenticatedUser,
) {
  const record = await findMedicalRecordWithSecretsById(recordId);
  if (!record) {
    throw new ApiError(404, "Medical record not found", "RECORD_NOT_FOUND");
  }

  await assertRecordAccess(record, requester, "CONTENT");

  let plaintext: Buffer;
  try {
    const ciphertext = await storageProvider.getEncryptedObject(
      record.storageKey,
      record.storageProvider,
    );
    plaintext = decryptBufferAes256Gcm(
      ciphertext,
      record.encryptionIv,
      record.encryptionAuthTag,
    );
  } catch {
    await createAuditLogEntry({
      actorId: requester.id,
      action: "RECORD_INTEGRITY_FAILED",
      resourceType: "MEDICAL_RECORD",
      resourceId: record.id,
    });
    throw new ApiError(
      422,
      "Document decryption or authentication tag check failed",
      "INTEGRITY_VERIFICATION_FAILED",
    );
  }

  const computedHash = computeSha256Hex(plaintext);
  if (computedHash !== record.sha256Hash) {
    await createAuditLogEntry({
      actorId: requester.id,
      action: "RECORD_INTEGRITY_FAILED",
      resourceType: "MEDICAL_RECORD",
      resourceId: record.id,
    });
    throw new ApiError(
      422,
      "Record integrity verification failed: hash mismatch detected",
      "INTEGRITY_VERIFICATION_FAILED",
    );
  }

  let integrityStatus: IntegrityStatus = "VERIFICATION_UNAVAILABLE";
  if (record.status === RecordStatus.ACTIVE && record.blockchainTxHash !== null) {
    const chainResult = await blockchainService.verifyRecord(
      record.blockchainRecordId,
      computedHash,
    );
    if (chainResult.status === "CHECKED") {
      if (!chainResult.exists || !chainResult.hashMatches) {
        await createAuditLogEntry({
          actorId: requester.id,
          action: "RECORD_INTEGRITY_FAILED",
          resourceType: "MEDICAL_RECORD",
          resourceId: record.id,
        });
        throw new ApiError(
          422,
          "On-chain integrity verification failed",
          "INTEGRITY_VERIFICATION_FAILED",
        );
      }
      integrityStatus = "VERIFIED";
    }
  }

  await createAuditLogEntry({
    actorId: requester.id,
    action: "RECORD_DOWNLOADED",
    resourceType: "MEDICAL_RECORD",
    resourceId: record.id,
  });

  return {
    buffer: plaintext,
    fileName: record.originalFileName,
    mimeType: record.mimeType,
    sha256Hash: record.sha256Hash,
    integrityStatus,
  };
}
