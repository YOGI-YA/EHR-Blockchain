import { env } from "../config/env.js";
import { HospitalVerificationStatus } from "../generated/prisma/client.js";
import {
  createVerifiedHospitalWithAdminInvite,
  listHospitalsForSuperAdmin,
  updateHospitalVerificationTx,
} from "../repositories/admin.repository.js";
import { queryAuditLogs } from "../repositories/audit.repository.js";
import { findUserByEmail } from "../repositories/user.repository.js";
import { ApiError } from "../utils/ApiError.js";
import { generateOpaqueToken, hashSessionToken } from "../utils/session.js";
import { emailService } from "./email.service.js";

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

export async function getAdminHospitalsList(
  status?: HospitalVerificationStatus,
) {
  return listHospitalsForSuperAdmin(status);
}

export async function onboardHospitalBySuperAdmin(
  actorId: string,
  input: {
    hospitalName: string;
    registrationCode: string;
    address: string;
    contactEmail: string;
    contactPhone: string;
    walletAddress?: string;
    adminFullName: string;
    adminEmail: string;
  },
) {
  const existingAdmin = await findUserByEmail(input.adminEmail);
  if (existingAdmin) {
    throw new ApiError(
      409,
      "An account with this administrator email already exists",
      "EMAIL_ALREADY_EXISTS",
    );
  }

  const rawToken = generateOpaqueToken(32);
  const inviteExpiresAt = new Date(
    Date.now() + env.INVITE_TTL_HOURS * 60 * 60 * 1000,
  );

  let created;
  try {
    created = await createVerifiedHospitalWithAdminInvite({
      actorId,
      ...input,
      inviteTokenHash: hashSessionToken(rawToken),
      inviteExpiresAt,
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ApiError(
        409,
        "A hospital with this registration code or administrator email already exists",
        "DUPLICATE_HOSPITAL",
      );
    }
    throw error;
  }

  const activationUrl = `${env.FRONTEND_URL}/activate?token=${encodeURIComponent(rawToken)}`;
  const delivery = await emailService.sendInvitationEmail({
    to: created.adminUser.email,
    recipientName: created.adminUser.fullName,
    roleLabel: "Hospital Administrator",
    activationUrl,
    expiresAt: inviteExpiresAt,
  });

  return {
    hospital: created.hospital,
    adminUser: created.adminUser,
    invitation: {
      delivered: delivery.delivered,
      expiresAt: inviteExpiresAt,
      ...(delivery.previewUrl ? { previewUrl: delivery.previewUrl } : {}),
    },
  };
}

export async function verifyOrSuspendHospital(
  hospitalId: string,
  actorId: string,
  verificationStatus: HospitalVerificationStatus,
) {
  const rawToken =
    verificationStatus === HospitalVerificationStatus.VERIFIED
      ? generateOpaqueToken(32)
      : undefined;
  const inviteExpiresAt = rawToken
    ? new Date(Date.now() + env.INVITE_TTL_HOURS * 60 * 60 * 1000)
    : undefined;

  const result = await updateHospitalVerificationTx({
    hospitalId,
    actorId,
    verificationStatus,
    inviteTokenHash: rawToken ? hashSessionToken(rawToken) : undefined,
    inviteExpiresAt,
  });

  if (!result) {
    throw new ApiError(404, "Hospital not found", "HOSPITAL_NOT_FOUND");
  }

  let invitation: {
    delivered: boolean;
    expiresAt: Date;
    previewUrl?: string;
  } | null = null;

  if (result.invitedAdmin && rawToken && inviteExpiresAt) {
    const activationUrl = `${env.FRONTEND_URL}/activate?token=${encodeURIComponent(rawToken)}`;
    const delivery = await emailService.sendInvitationEmail({
      to: result.invitedAdmin.email,
      recipientName: result.invitedAdmin.fullName,
      roleLabel: "Hospital Administrator",
      activationUrl,
      expiresAt: inviteExpiresAt,
    });
    invitation = {
      delivered: delivery.delivered,
      expiresAt: inviteExpiresAt,
      ...(delivery.previewUrl ? { previewUrl: delivery.previewUrl } : {}),
    };
  }

  return {
    hospital: result.hospital,
    ...(invitation ? { invitation } : {}),
  };
}

export async function getPlatformAuditLogs(filters: {
  page: number;
  limit: number;
  action?: string;
  resourceType?: string;
}) {
  return queryAuditLogs({
    where: {
      ...(filters.action ? { action: filters.action } : {}),
      ...(filters.resourceType ? { resourceType: filters.resourceType } : {}),
    },
    page: filters.page,
    limit: filters.limit,
  });
}
