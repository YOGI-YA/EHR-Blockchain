import { prisma } from "../config/prisma.js";
import {
  AccessGrantStatus,
  AccessRequestStatus,
  DoctorVerificationStatus,
  HospitalVerificationStatus,
} from "../generated/prisma/client.js";

export async function getDoctorDashboardSummary(userId: string) {
  const profile = await prisma.doctorProfile.findUnique({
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
      hospital: {
        select: {
          id: true,
          name: true,
          registrationCode: true,
          address: true,
        },
      },
    },
  });

  if (!profile) return null;

  const now = new Date();
  const [activeGrants, pendingRequestsCount, unreadNotificationCount] =
    await Promise.all([
      prisma.accessGrant.findMany({
        where: {
          doctorId: profile.id,
          status: AccessGrantStatus.ACTIVE,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        select: { patientId: true },
      }),
      prisma.accessRequest.count({
        where: {
          doctorId: profile.id,
          status: AccessRequestStatus.PENDING,
        },
      }),
      prisma.notification.count({
        where: { recipientId: userId, isRead: false },
      }),
    ]);

  const accessiblePatientCount = new Set(
    activeGrants.map((g) => g.patientId),
  ).size;

  return {
    profile,
    stats: {
      accessiblePatientCount,
      activeGrantCount: activeGrants.length,
      pendingRequestsCount,
      unreadNotificationCount,
    },
  };
}

export async function listAccessiblePatientsForDoctor(doctorId: string) {
  const now = new Date();
  const grants = await prisma.accessGrant.findMany({
    where: {
      doctorId,
      status: AccessGrantStatus.ACTIVE,
      revokedAt: null,
      expiresAt: { gt: now },
    },
    include: {
      patient: {
        select: {
          id: true,
          opaqueId: true,
          bloodGroup: true,
          gender: true,
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
            },
          },
        },
      },
    },
    orderBy: { grantedAt: "desc" },
  });

  const byPatient = new Map<
    string,
    {
      patientId: string;
      opaqueId: string;
      fullName: string;
      email: string;
      bloodGroup: string | null;
      gender: string | null;
      grantCount: number;
      latestGrantedAt: Date;
    }
  >();

  for (const grant of grants) {
    const existing = byPatient.get(grant.patient.id);
    if (existing) {
      existing.grantCount += 1;
    } else {
      byPatient.set(grant.patient.id, {
        patientId: grant.patient.id,
        opaqueId: grant.patient.opaqueId,
        fullName: grant.patient.user.fullName,
        email: grant.patient.user.email,
        bloodGroup: grant.patient.bloodGroup,
        gender: grant.patient.gender,
        grantCount: 1,
        latestGrantedAt: grant.grantedAt,
      });
    }
  }

  return Array.from(byPatient.values());
}

export async function listVerifiedDoctors() {
  return prisma.doctorProfile.findMany({
    where: {
      verificationStatus: DoctorVerificationStatus.VERIFIED,
      user: { isActive: true },
      hospital: { verificationStatus: HospitalVerificationStatus.VERIFIED },
    },
    select: {
      id: true,
      specialization: true,
      licenseNumber: true,
      walletAddress: true,
      verificationStatus: true,
      user: {
        select: {
          id: true,
          fullName: true,
          email: true,
        },
      },
      hospital: {
        select: {
          id: true,
          name: true,
          registrationCode: true,
        },
      },
    },
    orderBy: { user: { fullName: "asc" } },
  });
}
