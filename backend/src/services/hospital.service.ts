import { env } from "../config/env.js";
import {
  DoctorVerificationStatus,
  HospitalVerificationStatus,
  UserRole,
} from "../generated/prisma/client.js";
import {
  createInvitedDoctorUnderHospital,
  createPendingHospitalApplication,
  findHospitalById,
  listAllHospitals,
  listDoctorsForHospital,
  reissueDoctorInvitation,
  updateHospitalDetails,
  updateHospitalDoctor,
} from "../repositories/hospital.repository.js";
import { findUserByEmail } from "../repositories/user.repository.js";
import type { AuthenticatedUser } from "../types/express.d.ts";
import { ApiError } from "../utils/ApiError.js";
import { generateOpaqueToken, hashSessionToken } from "../utils/session.js";
import { emailService } from "./email.service.js";

function assertOwnHospitalAdmin(
  requester: AuthenticatedUser,
  hospitalId: string,
): void {
  if (
    requester.role !== UserRole.HOSPITAL_ADMIN ||
    requester.hospitalAdminProfile?.hospitalId !== hospitalId
  ) {
    throw new ApiError(
      403,
      "You are not authorized to manage this hospital",
      "FORBIDDEN",
    );
  }
  if (
    requester.hospitalAdminProfile.hospital.verificationStatus !==
    HospitalVerificationStatus.VERIFIED
  ) {
    throw new ApiError(
      403,
      "Hospital must be verified before performing administrative actions",
      "HOSPITAL_NOT_VERIFIED",
    );
  }
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

function buildActivationUrl(rawToken: string): string {
  return `${env.FRONTEND_URL}/activate?token=${encodeURIComponent(rawToken)}`;
}

export async function submitHospitalApplication(input: {
  hospitalName: string;
  registrationCode: string;
  address: string;
  contactEmail: string;
  contactPhone: string;
  walletAddress?: string;
  adminFullName: string;
  adminEmail: string;
}) {
  const existingAdmin = await findUserByEmail(input.adminEmail);
  if (existingAdmin) {
    throw new ApiError(
      409,
      "An account with this administrator email already exists",
      "EMAIL_ALREADY_EXISTS",
    );
  }

  try {
    return await createPendingHospitalApplication(input);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ApiError(
        409,
        "A hospital with this registration code or administrator email already exists",
        "DUPLICATE_HOSPITAL_APPLICATION",
      );
    }
    throw error;
  }
}

export async function getHospitalsDirectory() {
  return listAllHospitals();
}

export async function getHospitalDetails(
  hospitalId: string,
  requester: AuthenticatedUser,
) {
  const isOwnAdmin =
    requester.role === UserRole.HOSPITAL_ADMIN &&
    requester.hospitalAdminProfile?.hospitalId === hospitalId;

  const hospital = await findHospitalById(hospitalId, isOwnAdmin);
  if (!hospital) {
    throw new ApiError(404, "Hospital not found", "HOSPITAL_NOT_FOUND");
  }
  return hospital;
}

export async function updateHospitalByAdmin(
  hospitalId: string,
  requester: AuthenticatedUser,
  data: {
    name?: string;
    address?: string;
    contactEmail?: string;
    contactPhone?: string;
    walletAddress?: string;
  },
) {
  assertOwnHospitalAdmin(requester, hospitalId);
  return updateHospitalDetails(hospitalId, requester.id, data);
}

export async function getHospitalDoctorsByAdmin(
  hospitalId: string,
  requester: AuthenticatedUser,
) {
  assertOwnHospitalAdmin(requester, hospitalId);
  return listDoctorsForHospital(hospitalId);
}

export async function provisionHospitalDoctor(
  hospitalId: string,
  requester: AuthenticatedUser,
  input: {
    fullName: string;
    email: string;
    specialization: string;
    licenseNumber: string;
    walletAddress?: string;
    canUploadRecords: boolean;
  },
) {
  assertOwnHospitalAdmin(requester, hospitalId);

  const existing = await findUserByEmail(input.email);
  if (existing) {
    throw new ApiError(
      409,
      "An account with this email already exists",
      "EMAIL_ALREADY_EXISTS",
    );
  }

  const rawToken = generateOpaqueToken(32);
  const inviteExpiresAt = new Date(
    Date.now() + env.INVITE_TTL_HOURS * 60 * 60 * 1000,
  );

  let doctor;
  try {
    doctor = await createInvitedDoctorUnderHospital({
      hospitalId,
      actorId: requester.id,
      fullName: input.fullName,
      email: input.email,
      specialization: input.specialization,
      licenseNumber: input.licenseNumber,
      walletAddress: input.walletAddress,
      canUploadRecords: input.canUploadRecords,
      inviteTokenHash: hashSessionToken(rawToken),
      inviteExpiresAt,
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ApiError(
        409,
        "A doctor with this email or license number already exists",
        "DUPLICATE_DOCTOR",
      );
    }
    throw error;
  }

  const activationUrl = buildActivationUrl(rawToken);
  const delivery = await emailService.sendInvitationEmail({
    to: doctor.email,
    recipientName: doctor.fullName,
    roleLabel: "Doctor",
    activationUrl,
    expiresAt: inviteExpiresAt,
  });

  return {
    doctor,
    invitation: {
      delivered: delivery.delivered,
      expiresAt: inviteExpiresAt,
      ...(delivery.previewUrl ? { previewUrl: delivery.previewUrl } : {}),
    },
  };
}

export async function reissueHospitalDoctorInvite(
  hospitalId: string,
  doctorId: string,
  requester: AuthenticatedUser,
) {
  assertOwnHospitalAdmin(requester, hospitalId);

  const rawToken = generateOpaqueToken(32);
  const inviteExpiresAt = new Date(
    Date.now() + env.INVITE_TTL_HOURS * 60 * 60 * 1000,
  );

  const doctor = await reissueDoctorInvitation({
    hospitalId,
    doctorId,
    actorId: requester.id,
    inviteTokenHash: hashSessionToken(rawToken),
    inviteExpiresAt,
  });

  if (!doctor) {
    throw new ApiError(
      404,
      "Doctor not found in your hospital",
      "DOCTOR_NOT_FOUND",
    );
  }

  const activationUrl = buildActivationUrl(rawToken);
  const delivery = await emailService.sendInvitationEmail({
    to: doctor.user.email,
    recipientName: doctor.user.fullName,
    roleLabel: "Doctor",
    activationUrl,
    expiresAt: inviteExpiresAt,
  });

  return {
    invitation: {
      delivered: delivery.delivered,
      expiresAt: inviteExpiresAt,
      ...(delivery.previewUrl ? { previewUrl: delivery.previewUrl } : {}),
    },
  };
}

export async function updateDoctorStatusByAdmin(
  hospitalId: string,
  doctorId: string,
  requester: AuthenticatedUser,
  data: {
    verificationStatus?: DoctorVerificationStatus;
    canUploadRecords?: boolean;
    isActive?: boolean;
  },
) {
  assertOwnHospitalAdmin(requester, hospitalId);

  const updated = await updateHospitalDoctor(
    hospitalId,
    doctorId,
    requester.id,
    data,
  );

  if (!updated) {
    throw new ApiError(
      404,
      "Doctor not found in your hospital",
      "DOCTOR_NOT_FOUND",
    );
  }

  return updated;
}
