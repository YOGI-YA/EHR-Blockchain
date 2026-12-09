import { prisma } from "../config/prisma.js";
import { UserRole } from "../generated/prisma/client.js";

export const safeUserSelect = {
  id: true,
  fullName: true,
  email: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  patientProfile: {
    select: {
      id: true,
      opaqueId: true,
    },
  },
  doctorProfile: {
    select: {
      id: true,
      hospitalId: true,
      specialization: true,
      licenseNumber: true,
      verificationStatus: true,
      canUploadRecords: true,
      hospital: {
        select: {
          id: true,
          name: true,
          verificationStatus: true,
        },
      },
    },
  },
  hospitalAdminProfile: {
    select: {
      id: true,
      hospitalId: true,
      hospital: {
        select: {
          id: true,
          name: true,
          verificationStatus: true,
        },
      },
    },
  },
} as const;

export async function findUserByEmail(email: string) {
  return prisma.user.findUnique({
    where: { email },
    select: {
      ...safeUserSelect,
      passwordHash: true,
      failedLoginAttempts: true,
      lockedUntil: true,
      activatedAt: true,
    },
  });
}

export async function findSafeUserById(id: string) {
  return prisma.user.findUnique({
    where: { id },
    select: safeUserSelect,
  });
}

export async function createPatientAccount(data: {
  fullName: string;
  email: string;
  passwordHash: string;
}) {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        fullName: data.fullName,
        email: data.email,
        passwordHash: data.passwordHash,
        // Public registration is strictly restricted to PATIENT accounts.
        role: UserRole.PATIENT,
        activatedAt: new Date(),
        patientProfile: {
          create: {},
        },
      },
      select: safeUserSelect,
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "PATIENT_REGISTERED",
        resourceType: "USER",
        resourceId: user.id,
      },
    });

    return user;
  });
}

export async function recordFailedLoginAttempt(
  userId: string,
  failedLoginAttempts: number,
  lockedUntil: Date | null,
) {
  return prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        failedLoginAttempts,
        lockedUntil,
      },
    });

    if (lockedUntil) {
      await tx.auditLog.create({
        data: {
          actorId: userId,
          action: "ACCOUNT_LOCKED",
          resourceType: "USER",
          resourceId: userId,
          metadata: {
            failedLoginAttempts,
            lockedUntil: lockedUntil.toISOString(),
          },
        },
      });
    }
  });
}

export async function resetFailedLoginAttempts(userId: string) {
  return prisma.user.update({
    where: { id: userId },
    data: {
      failedLoginAttempts: 0,
      lockedUntil: null,
    },
  });
}

export async function createSessionRecord(data: {
  userId: string;
  tokenHash: string;
  csrfToken: string;
  expiresAt: Date;
  ipAddress?: string;
  userAgent?: string;
}) {
  return prisma.session.create({
    data: {
      userId: data.userId,
      tokenHash: data.tokenHash,
      csrfToken: data.csrfToken,
      expiresAt: data.expiresAt,
      ipAddress: data.ipAddress,
      userAgent: data.userAgent,
    },
  });
}

export async function findSessionByTokenHash(tokenHash: string) {
  return prisma.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: safeUserSelect,
      },
    },
  });
}

export async function revokeSessionById(sessionId: string, actorId: string) {
  return prisma.$transaction(async (tx) => {
    const session = await tx.session.update({
      where: { id: sessionId },
      data: { revokedAt: new Date() },
    });

    await tx.auditLog.create({
      data: {
        actorId,
        action: "USER_LOGGED_OUT",
        resourceType: "SESSION",
        resourceId: sessionId,
      },
    });

    return session;
  });
}

export async function findInvitationByTokenHash(tokenHash: string) {
  return prisma.invitationToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: safeUserSelect,
      },
    },
  });
}

export async function acceptInvitationTx(data: {
  invitationId: string;
  userId: string;
  passwordHash: string;
}) {
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    await tx.invitationToken.update({
      where: { id: data.invitationId },
      data: { usedAt: now },
    });

    const user = await tx.user.update({
      where: { id: data.userId },
      data: {
        passwordHash: data.passwordHash,
        activatedAt: now,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
      select: safeUserSelect,
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "ACCOUNT_ACTIVATED",
        resourceType: "USER",
        resourceId: user.id,
      },
    });

    return user;
  });
}

export async function createAuditLogEntry(data: {
  actorId?: string;
  hospitalId?: string;
  action: string;
  resourceType: string;
  resourceId: string;
}) {
  return prisma.auditLog.create({
    data: {
      actorId: data.actorId,
      hospitalId: data.hospitalId,
      action: data.action,
      resourceType: data.resourceType,
      resourceId: data.resourceId,
    },
  });
}
