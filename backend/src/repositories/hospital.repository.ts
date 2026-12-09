import { prisma } from "../config/prisma.js";
import {
  DoctorVerificationStatus,
  HospitalVerificationStatus,
  InvitationPurpose,
  UserRole,
} from "../generated/prisma/client.js";

export async function listAllHospitals() {
  return prisma.hospital.findMany({
    where: {
      verificationStatus: HospitalVerificationStatus.VERIFIED,
    },
    select: {
      id: true,
      name: true,
      registrationCode: true,
      address: true,
      contactEmail: true,
      contactPhone: true,
      walletAddress: true,
      verificationStatus: true,
      createdAt: true,
      _count: {
        select: {
          doctors: true,
          records: true,
        },
      },
    },
    orderBy: { name: "asc" },
  });
}

export async function findHospitalById(id: string, includeDetails: boolean) {
  return prisma.hospital.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      registrationCode: true,
      address: true,
      contactEmail: true,
      contactPhone: true,
      walletAddress: true,
      verificationStatus: true,
      verifiedAt: true,
      createdAt: true,
      updatedAt: true,
      _count: {
        select: {
          doctors: true,
          records: true,
        },
      },
      ...(includeDetails
        ? {
            doctors: {
              select: {
                id: true,
                specialization: true,
                licenseNumber: true,
                walletAddress: true,
                verificationStatus: true,
                canUploadRecords: true,
                createdAt: true,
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
              orderBy: { createdAt: "desc" as const },
            },
          }
        : {}),
    },
  });
}

export async function createPendingHospitalApplication(data: {
  hospitalName: string;
  registrationCode: string;
  address: string;
  contactEmail: string;
  contactPhone: string;
  walletAddress?: string;
  adminFullName: string;
  adminEmail: string;
}) {
  return prisma.$transaction(async (tx) => {
    const hospital = await tx.hospital.create({
      data: {
        name: data.hospitalName,
        registrationCode: data.registrationCode,
        address: data.address,
        contactEmail: data.contactEmail,
        contactPhone: data.contactPhone,
        walletAddress: data.walletAddress,
        verificationStatus: HospitalVerificationStatus.PENDING,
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
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: adminUser.id,
        hospitalId: hospital.id,
        action: "HOSPITAL_APPLICATION_SUBMITTED",
        resourceType: "HOSPITAL",
        resourceId: hospital.id,
      },
    });

    return { hospital, adminUser };
  });
}

export async function updateHospitalDetails(
  hospitalId: string,
  actorId: string,
  data: {
    name?: string;
    address?: string;
    contactEmail?: string;
    contactPhone?: string;
    walletAddress?: string;
  },
) {
  return prisma.$transaction(async (tx) => {
    const hospital = await tx.hospital.update({
      where: { id: hospitalId },
      data,
    });

    await tx.auditLog.create({
      data: {
        actorId,
        hospitalId,
        action: "HOSPITAL_UPDATED",
        resourceType: "HOSPITAL",
        resourceId: hospitalId,
      },
    });

    return hospital;
  });
}

export async function listDoctorsForHospital(hospitalId: string) {
  return prisma.doctorProfile.findMany({
    where: { hospitalId },
    select: {
      id: true,
      hospitalId: true,
      specialization: true,
      licenseNumber: true,
      walletAddress: true,
      verificationStatus: true,
      canUploadRecords: true,
      createdAt: true,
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
    orderBy: { createdAt: "desc" },
  });
}

export async function createInvitedDoctorUnderHospital(data: {
  hospitalId: string;
  actorId: string;
  fullName: string;
  email: string;
  specialization: string;
  licenseNumber: string;
  walletAddress?: string;
  canUploadRecords: boolean;
  inviteTokenHash: string;
  inviteExpiresAt: Date;
}) {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        fullName: data.fullName,
        email: data.email,
        passwordHash: null,
        role: UserRole.DOCTOR,
        doctorProfile: {
          create: {
            hospitalId: data.hospitalId,
            specialization: data.specialization,
            licenseNumber: data.licenseNumber,
            walletAddress: data.walletAddress,
            verificationStatus: DoctorVerificationStatus.VERIFIED,
            canUploadRecords: data.canUploadRecords,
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
        isActive: true,
        activatedAt: true,
        createdAt: true,
        doctorProfile: {
          select: {
            id: true,
            hospitalId: true,
            specialization: true,
            licenseNumber: true,
            walletAddress: true,
            verificationStatus: true,
            canUploadRecords: true,
          },
        },
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: data.actorId,
        hospitalId: data.hospitalId,
        action: "DOCTOR_PROVISIONED",
        resourceType: "DOCTOR_PROFILE",
        resourceId: user.doctorProfile!.id,
      },
    });

    return user;
  });
}

export async function reissueDoctorInvitation(data: {
  hospitalId: string;
  doctorId: string;
  actorId: string;
  inviteTokenHash: string;
  inviteExpiresAt: Date;
}) {
  return prisma.$transaction(async (tx) => {
    const doctor = await tx.doctorProfile.findUnique({
      where: { id: data.doctorId },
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
    });

    if (!doctor || doctor.hospitalId !== data.hospitalId) {
      return null;
    }

    await tx.invitationToken.updateMany({
      where: { userId: doctor.userId, usedAt: null },
      data: { usedAt: new Date() },
    });

    await tx.invitationToken.create({
      data: {
        userId: doctor.userId,
        tokenHash: data.inviteTokenHash,
        purpose: InvitationPurpose.ACCOUNT_ACTIVATION,
        expiresAt: data.inviteExpiresAt,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: data.actorId,
        hospitalId: data.hospitalId,
        action: "DOCTOR_INVITE_REISSUED",
        resourceType: "DOCTOR_PROFILE",
        resourceId: doctor.id,
      },
    });

    return doctor;
  });
}

export async function updateHospitalDoctor(
  hospitalId: string,
  doctorId: string,
  actorId: string,
  data: {
    verificationStatus?: DoctorVerificationStatus;
    canUploadRecords?: boolean;
    isActive?: boolean;
  },
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.doctorProfile.findUnique({
      where: { id: doctorId },
      select: { id: true, hospitalId: true, userId: true },
    });

    if (!existing || existing.hospitalId !== hospitalId) {
      return null;
    }

    if (data.isActive !== undefined) {
      await tx.user.update({
        where: { id: existing.userId },
        data: { isActive: data.isActive },
      });
    }

    const updated = await tx.doctorProfile.update({
      where: { id: doctorId },
      data: {
        ...(data.verificationStatus !== undefined
          ? { verificationStatus: data.verificationStatus }
          : {}),
        ...(data.canUploadRecords !== undefined
          ? { canUploadRecords: data.canUploadRecords }
          : {}),
      },
      select: {
        id: true,
        hospitalId: true,
        specialization: true,
        licenseNumber: true,
        verificationStatus: true,
        canUploadRecords: true,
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
    });

    const shouldRevokeSessions =
      data.verificationStatus === DoctorVerificationStatus.SUSPENDED ||
      data.isActive === false;

    if (shouldRevokeSessions) {
      await tx.session.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await tx.auditLog.create({
      data: {
        actorId,
        hospitalId,
        action: shouldRevokeSessions
          ? "DOCTOR_SUSPENDED_SESSIONS_REVOKED"
          : "DOCTOR_STATUS_UPDATED",
        resourceType: "DOCTOR_PROFILE",
        resourceId: doctorId,
      },
    });

    return updated;
  });
}
