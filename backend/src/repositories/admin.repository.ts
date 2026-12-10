import { prisma } from "../config/prisma.js";
import {
  HospitalVerificationStatus,
  InvitationPurpose,
  UserRole,
} from "../generated/prisma/client.js";

export async function listHospitalsForSuperAdmin(
  status?: HospitalVerificationStatus,
) {
  return prisma.hospital.findMany({
    where: status ? { verificationStatus: status } : undefined,
    include: {
      admins: {
        select: {
          id: true,
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
              isActive: true,
              activatedAt: true,
            },
          },
        },
      },
      _count: {
        select: {
          doctors: true,
          records: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function createVerifiedHospitalWithAdminInvite(data: {
  actorId: string;
  hospitalName: string;
  registrationCode: string;
  address: string;
  contactEmail: string;
  contactPhone: string;
  walletAddress?: string;
  adminFullName: string;
  adminEmail: string;
  inviteTokenHash: string;
  inviteExpiresAt: Date;
}) {
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    const hospital = await tx.hospital.create({
      data: {
        name: data.hospitalName,
        registrationCode: data.registrationCode,
        address: data.address,
        contactEmail: data.contactEmail,
        contactPhone: data.contactPhone,
        walletAddress: data.walletAddress,
        verificationStatus: HospitalVerificationStatus.VERIFIED,
        verifiedAt: now,
      },
    });

    const adminUser = await tx.user.create({
      data: {
        fullName: data.adminFullName,
        email: data.adminEmail,
        passwordHash: null,
        role: UserRole.HOSPITAL_ADMIN,
        hospitalAdminProfile: {
          create: {
            hospitalId: hospital.id,
          },
        },
        invitationTokens: {
          create: {
            tokenHash: data.inviteTokenHash,
            purpose: InvitationPurpose.ACCOUNT_ACTIVATION,
            expiresAt: data.inviteExpiresAt,
          },
        },
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        activatedAt: true,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: data.actorId,
        hospitalId: hospital.id,
        action: "HOSPITAL_ONBOARDED_BY_SUPER_ADMIN",
        resourceType: "HOSPITAL",
        resourceId: hospital.id,
      },
    });

    return { hospital, adminUser };
  });
}

export async function updateHospitalVerificationTx(data: {
  hospitalId: string;
  actorId: string;
  verificationStatus: HospitalVerificationStatus;
  inviteTokenHash?: string;
  inviteExpiresAt?: Date;
}) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.hospital.findUnique({
      where: { id: data.hospitalId },
      include: {
        admins: {
          include: {
            user: {
              select: {
                id: true,
                fullName: true,
                email: true,
                activatedAt: true,
              },
            },
          },
        },
        doctors: {
          select: { userId: true },
        },
      },
    });

    if (!existing) return null;

    const updatedHospital = await tx.hospital.update({
      where: { id: data.hospitalId },
      data: {
        verificationStatus: data.verificationStatus,
        ...(data.verificationStatus === HospitalVerificationStatus.VERIFIED
          ? { verifiedAt: existing.verifiedAt ?? new Date() }
          : {}),
      },
    });

    let invitedAdmin: { id: string; fullName: string; email: string } | null =
      null;

    if (
      data.verificationStatus === HospitalVerificationStatus.VERIFIED &&
      data.inviteTokenHash &&
      data.inviteExpiresAt
    ) {
      const pendingAdmin = existing.admins.find(
        (a) => a.user.activatedAt === null,
      );
      if (pendingAdmin) {
        await tx.invitationToken.updateMany({
          where: { userId: pendingAdmin.user.id, usedAt: null },
          data: { usedAt: new Date() },
        });
        await tx.invitationToken.create({
          data: {
            userId: pendingAdmin.user.id,
            tokenHash: data.inviteTokenHash,
            purpose: InvitationPurpose.ACCOUNT_ACTIVATION,
            expiresAt: data.inviteExpiresAt,
          },
        });
        invitedAdmin = pendingAdmin.user;
      }
    }

    if (data.verificationStatus === HospitalVerificationStatus.SUSPENDED) {
      const staffUserIds = [
        ...existing.admins.map((a) => a.user.id),
        ...existing.doctors.map((d) => d.userId),
      ];
      if (staffUserIds.length > 0) {
        await tx.session.updateMany({
          where: { userId: { in: staffUserIds }, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    }

    await tx.auditLog.create({
      data: {
        actorId: data.actorId,
        hospitalId: data.hospitalId,
        action: `HOSPITAL_STATUS_${data.verificationStatus}`,
        resourceType: "HOSPITAL",
        resourceId: data.hospitalId,
      },
    });

    return { hospital: updatedHospital, invitedAdmin };
  });
}
