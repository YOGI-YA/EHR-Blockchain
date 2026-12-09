import { prisma } from "../config/prisma.js";
import {
  AccessGrantStatus,
  AccessRequestStatus,
  AccessScope,
  NotificationType,
  type Prisma,
} from "../generated/prisma/client.js";

const requestInclude = {
  patient: {
    select: {
      id: true,
      opaqueId: true,
      userId: true,
      user: { select: { id: true, fullName: true, email: true } },
    },
  },
  doctor: {
    select: {
      id: true,
      userId: true,
      hospitalId: true,
      specialization: true,
      licenseNumber: true,
      user: { select: { id: true, fullName: true, email: true } },
      hospital: { select: { id: true, name: true } },
    },
  },
  record: {
    select: {
      id: true,
      title: true,
      recordType: true,
      blockchainRecordId: true,
    },
  },
} as const;

const grantInclude = {
  patient: {
    select: {
      id: true,
      opaqueId: true,
      userId: true,
      user: { select: { id: true, fullName: true, email: true } },
    },
  },
  doctor: {
    select: {
      id: true,
      userId: true,
      hospitalId: true,
      specialization: true,
      licenseNumber: true,
      user: { select: { id: true, fullName: true, email: true } },
      hospital: { select: { id: true, name: true } },
    },
  },
  record: {
    select: {
      id: true,
      title: true,
      recordType: true,
      blockchainRecordId: true,
    },
  },
} as const;

export async function findDoctorTargetById(doctorId: string) {
  return prisma.doctorProfile.findUnique({
    where: { id: doctorId },
    select: {
      id: true,
      userId: true,
      hospitalId: true,
      verificationStatus: true,
      user: { select: { fullName: true, isActive: true } },
    },
  });
}

export async function findRecordOwnership(recordId: string) {
  return prisma.medicalRecord.findUnique({
    where: { id: recordId },
    select: { id: true, patientId: true, blockchainRecordId: true, title: true },
  });
}

export async function findPendingDuplicateRequest(params: {
  patientId: string;
  doctorId: string;
  scope: AccessScope;
  recordId?: string;
}) {
  return prisma.accessRequest.findFirst({
    where: {
      patientId: params.patientId,
      doctorId: params.doctorId,
      scope: params.scope,
      recordId: params.recordId ?? null,
      status: AccessRequestStatus.PENDING,
    },
    select: { id: true },
  });
}

export async function createAccessRequestWithNotify(data: {
  patientId: string;
  patientUserId: string;
  doctorId: string;
  doctorUserId: string;
  doctorName: string;
  hospitalId: string;
  scope: AccessScope;
  recordId?: string;
  purpose: string;
  requestedDurationDays: number;
}) {
  return prisma.$transaction(async (tx) => {
    const reqRecord = await tx.accessRequest.create({
      data: {
        patientId: data.patientId,
        doctorId: data.doctorId,
        scope: data.scope,
        recordId: data.recordId,
        purpose: data.purpose,
        requestedDurationDays: data.requestedDurationDays,
        status: AccessRequestStatus.PENDING,
      },
      include: requestInclude,
    });

    await tx.auditLog.create({
      data: {
        actorId: data.doctorUserId,
        hospitalId: data.hospitalId,
        action: "ACCESS_REQUEST_CREATED",
        resourceType: "ACCESS_REQUEST",
        resourceId: reqRecord.id,
        metadata: {
          patientId: data.patientId,
          scope: data.scope,
          recordId: data.recordId ?? null,
        },
      },
    });

    await tx.notification.create({
      data: {
        recipientId: data.patientUserId,
        type: NotificationType.ACCESS_REQUEST_RECEIVED,
        title: "New Record Access Request",
        message: `${data.doctorName} requested ${data.scope === AccessScope.ALL_RECORDS ? "access to your medical records" : "access to a specific medical record"}.`,
        metadata: {
          accessRequestId: reqRecord.id,
          doctorId: data.doctorId,
        },
      },
    });

    return reqRecord;
  });
}

export async function findAccessRequestById(requestId: string) {
  return prisma.accessRequest.findUnique({
    where: { id: requestId },
    include: requestInclude,
  });
}

export async function approveAccessRequestTx(data: {
  requestId: string;
  patientId: string;
  patientUserId: string;
  patientName: string;
  doctorId: string;
  doctorUserId: string;
  scope: AccessScope;
  recordId: string | null;
  expiresAt: Date;
  initialGrantStatus: AccessGrantStatus;
  decisionNote?: string;
}) {
  return prisma.$transaction(async (tx) => {
    const updatedRequest = await tx.accessRequest.update({
      where: { id: data.requestId },
      data: {
        status: AccessRequestStatus.APPROVED,
        decidedAt: new Date(),
        decisionNote: data.decisionNote,
      },
      include: requestInclude,
    });

    const grant = await tx.accessGrant.create({
      data: {
        patientId: data.patientId,
        doctorId: data.doctorId,
        scope: data.scope,
        recordId: data.recordId,
        status: data.initialGrantStatus,
        expiresAt: data.expiresAt,
      },
      include: grantInclude,
    });

    await tx.auditLog.create({
      data: {
        actorId: data.patientUserId,
        action: "ACCESS_REQUEST_APPROVED",
        resourceType: "ACCESS_GRANT",
        resourceId: grant.id,
        metadata: {
          accessRequestId: data.requestId,
          doctorId: data.doctorId,
          scope: data.scope,
        },
      },
    });

    await tx.notification.create({
      data: {
        recipientId: data.doctorUserId,
        type: NotificationType.ACCESS_REQUEST_APPROVED,
        title: "Access Request Approved",
        message: `${data.patientName} approved your access request.`,
        metadata: {
          accessRequestId: data.requestId,
          accessGrantId: grant.id,
        },
      },
    });

    return { updatedRequest, grant };
  });
}

export async function rejectAccessRequestTx(data: {
  requestId: string;
  patientUserId: string;
  patientName: string;
  doctorUserId: string;
  decisionNote?: string;
}) {
  return prisma.$transaction(async (tx) => {
    const updatedRequest = await tx.accessRequest.update({
      where: { id: data.requestId },
      data: {
        status: AccessRequestStatus.REJECTED,
        decidedAt: new Date(),
        decisionNote: data.decisionNote,
      },
      include: requestInclude,
    });

    await tx.auditLog.create({
      data: {
        actorId: data.patientUserId,
        action: "ACCESS_REQUEST_REJECTED",
        resourceType: "ACCESS_REQUEST",
        resourceId: data.requestId,
      },
    });

    await tx.notification.create({
      data: {
        recipientId: data.doctorUserId,
        type: NotificationType.ACCESS_REQUEST_REJECTED,
        title: "Access Request Rejected",
        message: `${data.patientName} declined your access request.`,
        metadata: {
          accessRequestId: data.requestId,
        },
      },
    });

    return updatedRequest;
  });
}

export async function createDirectAccessGrantTx(data: {
  patientId: string;
  patientUserId: string;
  patientName: string;
  doctorId: string;
  doctorUserId: string;
  scope: AccessScope;
  recordId: string | null;
  expiresAt: Date;
  initialGrantStatus: AccessGrantStatus;
}) {
  return prisma.$transaction(async (tx) => {
    const grant = await tx.accessGrant.create({
      data: {
        patientId: data.patientId,
        doctorId: data.doctorId,
        scope: data.scope,
        recordId: data.recordId,
        status: data.initialGrantStatus,
        expiresAt: data.expiresAt,
      },
      include: grantInclude,
    });

    await tx.auditLog.create({
      data: {
        actorId: data.patientUserId,
        action: "ACCESS_GRANT_CREATED",
        resourceType: "ACCESS_GRANT",
        resourceId: grant.id,
        metadata: {
          doctorId: data.doctorId,
          scope: data.scope,
          recordId: data.recordId,
        },
      },
    });

    await tx.notification.create({
      data: {
        recipientId: data.doctorUserId,
        type: NotificationType.ACCESS_REQUEST_APPROVED,
        title: "Record Access Granted",
        message: `${data.patientName} granted you access to medical records.`,
        metadata: {
          accessGrantId: grant.id,
        },
      },
    });

    return grant;
  });
}

export async function updateAccessGrantChainState(options: {
  grantId: string;
  actorId: string;
  status: AccessGrantStatus;
  blockchainTxHash?: string;
  action: string;
  metadata?: Prisma.InputJsonValue;
}) {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.accessGrant.update({
      where: { id: options.grantId },
      data: {
        status: options.status,
        ...(options.blockchainTxHash !== undefined
          ? { blockchainTxHash: options.blockchainTxHash }
          : {}),
      },
      include: grantInclude,
    });

    await tx.auditLog.create({
      data: {
        actorId: options.actorId,
        action: options.action,
        resourceType: "ACCESS_GRANT",
        resourceId: options.grantId,
        transactionRef: options.blockchainTxHash,
        metadata: options.metadata,
      },
    });

    return updated;
  });
}

export async function findAccessGrantById(grantId: string) {
  return prisma.accessGrant.findUnique({
    where: { id: grantId },
    include: grantInclude,
  });
}

export async function revokeAccessGrantTx(data: {
  grantId: string;
  patientUserId: string;
  patientName: string;
  doctorUserId: string;
  revokeTxHash?: string;
}) {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.accessGrant.update({
      where: { id: data.grantId },
      data: {
        status: AccessGrantStatus.REVOKED,
        revokedAt: new Date(),
        ...(data.revokeTxHash !== undefined
          ? { revokeTxHash: data.revokeTxHash }
          : {}),
      },
      include: grantInclude,
    });

    await tx.auditLog.create({
      data: {
        actorId: data.patientUserId,
        action: "ACCESS_GRANT_REVOKED",
        resourceType: "ACCESS_GRANT",
        resourceId: data.grantId,
        transactionRef: data.revokeTxHash,
      },
    });

    await tx.notification.create({
      data: {
        recipientId: data.doctorUserId,
        type: NotificationType.ACCESS_GRANT_REVOKED,
        title: "Record Access Revoked",
        message: `${data.patientName} revoked your access grant.`,
        metadata: {
          accessGrantId: data.grantId,
        },
      },
    });

    return updated;
  });
}

export async function queryAccessRequests(options: {
  where: Prisma.AccessRequestWhereInput;
  page: number;
  limit: number;
}) {
  const skip = (options.page - 1) * options.limit;
  const [items, total] = await Promise.all([
    prisma.accessRequest.findMany({
      where: options.where,
      include: requestInclude,
      orderBy: { requestedAt: "desc" },
      skip,
      take: options.limit,
    }),
    prisma.accessRequest.count({ where: options.where }),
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

export async function queryAccessGrants(options: {
  where: Prisma.AccessGrantWhereInput;
  page: number;
  limit: number;
}) {
  const skip = (options.page - 1) * options.limit;
  const [items, total] = await Promise.all([
    prisma.accessGrant.findMany({
      where: options.where,
      include: grantInclude,
      orderBy: { grantedAt: "desc" },
      skip,
      take: options.limit,
    }),
    prisma.accessGrant.count({ where: options.where }),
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
