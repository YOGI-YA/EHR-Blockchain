import { prisma } from "../config/prisma.js";
import {
  AccessGrantStatus,
  AccessScope,
  NotificationType,
  RecordStatus,
  type Prisma,
} from "../generated/prisma/client.js";

export const recordListSelect = {
  id: true,
  patientId: true,
  hospitalId: true,
  uploadedById: true,
  title: true,
  recordType: true,
  originalFileName: true,
  mimeType: true,
  fileSizeBytes: true,
  storageProvider: true,
  ipfsCid: true,
  sha256Hash: true,
  blockchainRecordId: true,
  blockchainTxHash: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  hospital: {
    select: {
      id: true,
      name: true,
      registrationCode: true,
    },
  },
  uploadedBy: {
    select: {
      id: true,
      fullName: true,
      role: true,
    },
  },
  patient: {
    select: {
      id: true,
      opaqueId: true,
      user: {
        select: {
          fullName: true,
        },
      },
    },
  },
} as const;

export async function findPatientTargetById(patientId: string) {
  return prisma.patientProfile.findUnique({
    where: { id: patientId },
    select: {
      id: true,
      userId: true,
      opaqueId: true,
    },
  });
}

export async function createMedicalRecordWithAudit(data: {
  patientId: string;
  patientUserId: string;
  hospitalId: string;
  uploadedById: string;
  title: string;
  recordType: string;
  originalFileName: string;
  mimeType: string;
  fileSizeBytes: number;
  storageProvider: string;
  storageKey: string;
  ipfsCid: string | null;
  encryptionIv: string;
  encryptionAuthTag: string;
  sha256Hash: string;
  blockchainRecordId: string;
}) {
  return prisma.$transaction(async (tx) => {
    const record = await tx.medicalRecord.create({
      data: {
        patientId: data.patientId,
        hospitalId: data.hospitalId,
        uploadedById: data.uploadedById,
        title: data.title,
        recordType: data.recordType,
        originalFileName: data.originalFileName,
        mimeType: data.mimeType,
        fileSizeBytes: data.fileSizeBytes,
        storageProvider: data.storageProvider,
        storageKey: data.storageKey,
        ipfsCid: data.ipfsCid,
        encryptionIv: data.encryptionIv,
        encryptionAuthTag: data.encryptionAuthTag,
        sha256Hash: data.sha256Hash,
        blockchainRecordId: data.blockchainRecordId,
        status: RecordStatus.PENDING_CHAIN,
      },
      select: recordListSelect,
    });

    await tx.auditLog.create({
      data: {
        actorId: data.uploadedById,
        hospitalId: data.hospitalId,
        action: "RECORD_UPLOADED",
        resourceType: "MEDICAL_RECORD",
        resourceId: record.id,
        metadata: {
          patientId: data.patientId,
          blockchainRecordId: data.blockchainRecordId,
          sha256Hash: data.sha256Hash,
        },
      },
    });

    await tx.notification.create({
      data: {
        recipientId: data.patientUserId,
        type: NotificationType.RECORD_UPLOADED,
        title: "New Medical Record Uploaded",
        message: `A new record "${data.title}" (${data.recordType}) was uploaded to your health vault.`,
        metadata: {
          recordId: record.id,
          hospitalId: data.hospitalId,
        },
      },
    });

    return record;
  });
}

export async function findMedicalRecordWithSecretsById(recordId: string) {
  return prisma.medicalRecord.findUnique({
    where: { id: recordId },
    include: {
      hospital: {
        select: { id: true, name: true, registrationCode: true },
      },
      uploadedBy: {
        select: { id: true, fullName: true, role: true },
      },
      patient: {
        select: {
          id: true,
          opaqueId: true,
          userId: true,
          user: { select: { fullName: true } },
        },
      },
    },
  });
}

export async function findActiveDoctorGrantForRecord(
  doctorId: string,
  patientId: string,
  recordId: string,
) {
  return prisma.accessGrant.findFirst({
    where: {
      doctorId,
      patientId,
      status: AccessGrantStatus.ACTIVE,
      revokedAt: null,
      expiresAt: { gt: new Date() },
      OR: [
        { scope: AccessScope.ALL_RECORDS },
        { scope: AccessScope.SPECIFIC_RECORD, recordId },
      ],
    },
    select: {
      id: true,
      scope: true,
      expiresAt: true,
      blockchainTxHash: true,
    },
  });
}

export async function listActiveDoctorGrants(doctorId: string) {
  return prisma.accessGrant.findMany({
    where: {
      doctorId,
      status: AccessGrantStatus.ACTIVE,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: {
      patientId: true,
      scope: true,
      recordId: true,
    },
  });
}

export async function queryMedicalRecords(options: {
  where: Prisma.MedicalRecordWhereInput;
  page: number;
  limit: number;
}) {
  const skip = (options.page - 1) * options.limit;
  const [items, total] = await Promise.all([
    prisma.medicalRecord.findMany({
      where: options.where,
      select: recordListSelect,
      orderBy: { createdAt: "desc" },
      skip,
      take: options.limit,
    }),
    prisma.medicalRecord.count({ where: options.where }),
  ]);

  return {
    items,
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / options.limit)),
    },
  };
}

export async function updateRecordBlockchainResult(options: {
  recordId: string;
  actorId: string;
  hospitalId: string;
  status: RecordStatus;
  blockchainTxHash?: string;
  action: string;
  metadata?: Prisma.InputJsonValue;
}) {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.medicalRecord.update({
      where: { id: options.recordId },
      data: {
        status: options.status,
        ...(options.blockchainTxHash !== undefined
          ? { blockchainTxHash: options.blockchainTxHash }
          : {}),
      },
      select: recordListSelect,
    });

    await tx.auditLog.create({
      data: {
        actorId: options.actorId,
        hospitalId: options.hospitalId,
        action: options.action,
        resourceType: "MEDICAL_RECORD",
        resourceId: options.recordId,
        transactionRef: options.blockchainTxHash,
        metadata: options.metadata,
      },
    });

    return updated;
  });
}
