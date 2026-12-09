import { prisma } from "../config/prisma.js";
import { AccessGrantStatus, AccessRequestStatus } from "../generated/prisma/client.js";

export async function getPatientDashboardSummary(userId: string) {
  const profile = await prisma.patientProfile.findUnique({
    where: { userId },
    include: {
      user: {
        select: {
          id: true,
          fullName: true,
          email: true,
          role: true,
          createdAt: true,
        },
      },
    },
  });

  if (!profile) return null;

  const now = new Date();
  const [recordCount, activeGrantCount, pendingRequestCount, unreadNotificationCount] =
    await Promise.all([
      prisma.medicalRecord.count({ where: { patientId: profile.id } }),
      prisma.accessGrant.count({
        where: {
          patientId: profile.id,
          status: AccessGrantStatus.ACTIVE,
          revokedAt: null,
          expiresAt: { gt: now },
        },
      }),
      prisma.accessRequest.count({
        where: {
          patientId: profile.id,
          status: AccessRequestStatus.PENDING,
        },
      }),
      prisma.notification.count({
        where: { recipientId: userId, isRead: false },
      }),
    ]);

  return {
    profile,
    stats: {
      recordCount,
      activeGrantCount,
      pendingRequestCount,
      unreadNotificationCount,
    },
  };
}

export async function updatePatientProfileByUserId(
  userId: string,
  data: {
    fullName?: string;
    dateOfBirth?: Date;
    gender?: string;
    bloodGroup?: string;
    phone?: string;
    emergencyContact?: string;
  },
) {
  const { fullName, ...profileFields } = data;

  return prisma.$transaction(async (tx) => {
    if (fullName !== undefined) {
      await tx.user.update({
        where: { id: userId },
        data: { fullName },
      });
    }

    const updated = await tx.patientProfile.update({
      where: { userId },
      data: profileFields,
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            role: true,
            createdAt: true,
          },
        },
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: userId,
        action: "PATIENT_PROFILE_UPDATED",
        resourceType: "PATIENT_PROFILE",
        resourceId: updated.id,
      },
    });

    return updated;
  });
}

export async function findPatientByIdWithGrantCheck(
  patientId: string,
  doctorId?: string,
) {
  const profile = await prisma.patientProfile.findUnique({
    where: { id: patientId },
    include: {
      user: {
        select: {
          id: true,
          fullName: true,
          email: true,
          role: true,
          createdAt: true,
        },
      },
    },
  });

  if (!profile) return { profile: null, hasGrant: false };

  if (!doctorId) {
    return { profile, hasGrant: true };
  }

  const activeGrant = await prisma.accessGrant.findFirst({
    where: {
      patientId,
      doctorId,
      status: AccessGrantStatus.ACTIVE,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: { id: true },
  });

  return { profile, hasGrant: Boolean(activeGrant) };
}

export async function findPatientByExactIdentifier(identifier: string) {
  const trimmed = identifier.trim();
  return prisma.patientProfile.findFirst({
    where: {
      OR: [
        { opaqueId: trimmed },
        { user: { email: trimmed.toLowerCase(), isActive: true } },
      ],
    },
    select: {
      id: true,
      opaqueId: true,
      user: {
        select: {
          id: true,
          fullName: true,
          email: true,
        },
      },
    },
  });
}
