import {
  AccessGrantStatus,
  AccessRequestStatus,
  AccessScope,
  DoctorVerificationStatus,
  UserRole,
} from "../generated/prisma/client.js";
import {
  approveAccessRequestTx,
  createAccessRequestWithNotify,
  createDirectAccessGrantTx,
  findAccessGrantById,
  findAccessRequestById,
  findDoctorTargetById,
  findPendingDuplicateRequest,
  findRecordOwnership,
  queryAccessGrants,
  queryAccessRequests,
  rejectAccessRequestTx,
  revokeAccessGrantTx,
  updateAccessGrantChainState,
} from "../repositories/access.repository.js";
import { findPatientTargetById } from "../repositories/record.repository.js";
import type { AuthenticatedUser } from "../types/express.d.ts";
import { ApiError } from "../utils/ApiError.js";
import { blockchainService } from "./blockchain.service.js";

function computeExpiryDate(durationDays: number): Date {
  return new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);
}

async function syncGrantToBlockchain(params: {
  grantId: string;
  actorId: string;
  patientOpaqueId: string;
  doctorId: string;
  blockchainRecordId: string | null;
  expiresAt: Date;
}) {
  const result = await blockchainService.grantAccess({
    patientOpaqueId: params.patientOpaqueId,
    doctorId: params.doctorId,
    blockchainRecordId: params.blockchainRecordId,
    expiresAt: params.expiresAt,
  });

  if (result.status === "CONFIRMED") {
    return updateAccessGrantChainState({
      grantId: params.grantId,
      actorId: params.actorId,
      status: AccessGrantStatus.ACTIVE,
      blockchainTxHash: result.txHash,
      action: "ACCESS_GRANT_CHAIN_CONFIRMED",
      metadata: { gasUsed: result.gasUsed },
    });
  }

  if (result.status === "FAILED") {
    return updateAccessGrantChainState({
      grantId: params.grantId,
      actorId: params.actorId,
      status: AccessGrantStatus.CHAIN_FAILED,
      action: "ACCESS_GRANT_CHAIN_FAILED",
      metadata: { reason: result.reason },
    });
  }

  return null;
}

export async function createAccessRequest(
  requester: AuthenticatedUser,
  input: {
    patientId: string;
    scope: AccessScope;
    recordId?: string;
    purpose: string;
    requestedDurationDays: number;
  },
) {
  if (requester.role !== UserRole.DOCTOR || !requester.doctorProfile) {
    throw new ApiError(403, "Only doctors can request record access", "FORBIDDEN");
  }

  if (
    requester.doctorProfile.verificationStatus !==
    DoctorVerificationStatus.VERIFIED
  ) {
    throw new ApiError(
      403,
      "Only verified doctors can request record access",
      "DOCTOR_NOT_VERIFIED",
    );
  }

  const patient = await findPatientTargetById(input.patientId);
  if (!patient) {
    throw new ApiError(404, "Patient not found", "PATIENT_NOT_FOUND");
  }

  if (input.scope === AccessScope.SPECIFIC_RECORD && input.recordId) {
    const rec = await findRecordOwnership(input.recordId);
    if (!rec || rec.patientId !== patient.id) {
      throw new ApiError(
        404,
        "Specified medical record does not exist for this patient",
        "RECORD_NOT_FOUND",
      );
    }
  }

  const duplicate = await findPendingDuplicateRequest({
    patientId: patient.id,
    doctorId: requester.doctorProfile.id,
    scope: input.scope,
    recordId: input.recordId,
  });

  if (duplicate) {
    throw new ApiError(
      409,
      "A pending access request already exists for this scope",
      "DUPLICATE_ACCESS_REQUEST",
    );
  }

  return createAccessRequestWithNotify({
    patientId: patient.id,
    patientUserId: patient.userId,
    doctorId: requester.doctorProfile.id,
    doctorUserId: requester.id,
    doctorName: requester.fullName,
    hospitalId: requester.doctorProfile.hospitalId,
    scope: input.scope,
    recordId: input.recordId,
    purpose: input.purpose,
    requestedDurationDays: input.requestedDurationDays,
  });
}

export async function listScopedAccessRequests(
  requester: AuthenticatedUser,
  filters: { page: number; limit: number; status?: AccessRequestStatus },
) {
  if (requester.role === UserRole.PATIENT && requester.patientProfile) {
    return queryAccessRequests({
      where: {
        patientId: requester.patientProfile.id,
        ...(filters.status ? { status: filters.status } : {}),
      },
      page: filters.page,
      limit: filters.limit,
    });
  }

  if (requester.role === UserRole.DOCTOR && requester.doctorProfile) {
    return queryAccessRequests({
      where: {
        doctorId: requester.doctorProfile.id,
        ...(filters.status ? { status: filters.status } : {}),
      },
      page: filters.page,
      limit: filters.limit,
    });
  }

  throw new ApiError(403, "Forbidden", "FORBIDDEN");
}

export async function approveAccessRequest(
  requestId: string,
  requester: AuthenticatedUser,
  input: { decisionNote?: string; durationDays?: number },
) {
  if (requester.role !== UserRole.PATIENT || !requester.patientProfile) {
    throw new ApiError(
      403,
      "Only patients can approve access requests",
      "FORBIDDEN",
    );
  }

  const existing = await findAccessRequestById(requestId);
  if (!existing) {
    throw new ApiError(
      404,
      "Access request not found",
      "ACCESS_REQUEST_NOT_FOUND",
    );
  }

  if (existing.patientId !== requester.patientProfile.id) {
    throw new ApiError(
      403,
      "You cannot decide another patient's access request",
      "FORBIDDEN",
    );
  }

  if (existing.status !== AccessRequestStatus.PENDING) {
    throw new ApiError(
      409,
      "This access request has already been decided",
      "REQUEST_ALREADY_DECIDED",
    );
  }

  const durationDays = input.durationDays ?? existing.requestedDurationDays;
  const expiresAt = computeExpiryDate(durationDays);
  const chainConfigured = blockchainService.isConfigured();

  const { updatedRequest, grant } = await approveAccessRequestTx({
    requestId: existing.id,
    patientId: existing.patientId,
    patientUserId: requester.id,
    patientName: requester.fullName,
    doctorId: existing.doctorId,
    doctorUserId: existing.doctor.userId,
    scope: existing.scope,
    recordId: existing.recordId,
    expiresAt,
    initialGrantStatus: chainConfigured
      ? AccessGrantStatus.PENDING_CHAIN
      : AccessGrantStatus.ACTIVE,
    decisionNote: input.decisionNote,
  });

  if (chainConfigured) {
    const syncedGrant = await syncGrantToBlockchain({
      grantId: grant.id,
      actorId: requester.id,
      patientOpaqueId: existing.patient.opaqueId,
      doctorId: existing.doctorId,
      blockchainRecordId: existing.record?.blockchainRecordId ?? null,
      expiresAt,
    });
    if (syncedGrant) {
      return { accessRequest: updatedRequest, grant: syncedGrant };
    }
  }

  return { accessRequest: updatedRequest, grant };
}

export async function rejectAccessRequest(
  requestId: string,
  requester: AuthenticatedUser,
  input: { decisionNote?: string },
) {
  if (requester.role !== UserRole.PATIENT || !requester.patientProfile) {
    throw new ApiError(
      403,
      "Only patients can reject access requests",
      "FORBIDDEN",
    );
  }

  const existing = await findAccessRequestById(requestId);
  if (!existing) {
    throw new ApiError(
      404,
      "Access request not found",
      "ACCESS_REQUEST_NOT_FOUND",
    );
  }

  if (existing.patientId !== requester.patientProfile.id) {
    throw new ApiError(
      403,
      "You cannot decide another patient's access request",
      "FORBIDDEN",
    );
  }

  if (existing.status !== AccessRequestStatus.PENDING) {
    throw new ApiError(
      409,
      "This access request has already been decided",
      "REQUEST_ALREADY_DECIDED",
    );
  }

  return rejectAccessRequestTx({
    requestId: existing.id,
    patientUserId: requester.id,
    patientName: requester.fullName,
    doctorUserId: existing.doctor.userId,
    decisionNote: input.decisionNote,
  });
}

export async function listScopedAccessGrants(
  requester: AuthenticatedUser,
  filters: { page: number; limit: number; status?: AccessGrantStatus },
) {
  if (requester.role === UserRole.PATIENT && requester.patientProfile) {
    return queryAccessGrants({
      where: {
        patientId: requester.patientProfile.id,
        ...(filters.status ? { status: filters.status } : {}),
      },
      page: filters.page,
      limit: filters.limit,
    });
  }

  if (requester.role === UserRole.DOCTOR && requester.doctorProfile) {
    return queryAccessGrants({
      where: {
        doctorId: requester.doctorProfile.id,
        ...(filters.status ? { status: filters.status } : {}),
      },
      page: filters.page,
      limit: filters.limit,
    });
  }

  throw new ApiError(403, "Forbidden", "FORBIDDEN");
}

export async function createDirectAccessGrant(
  requester: AuthenticatedUser,
  input: {
    doctorId: string;
    scope: AccessScope;
    recordId?: string;
    durationDays: number;
  },
) {
  if (requester.role !== UserRole.PATIENT || !requester.patientProfile) {
    throw new ApiError(403, "Only patients can grant record access", "FORBIDDEN");
  }

  const doctor = await findDoctorTargetById(input.doctorId);
  if (
    !doctor ||
    !doctor.user.isActive ||
    doctor.verificationStatus !== DoctorVerificationStatus.VERIFIED
  ) {
    throw new ApiError(
      404,
      "Verified active doctor not found",
      "DOCTOR_NOT_FOUND",
    );
  }

  let blockchainRecordId: string | null = null;
  if (input.scope === AccessScope.SPECIFIC_RECORD && input.recordId) {
    const rec = await findRecordOwnership(input.recordId);
    if (!rec || rec.patientId !== requester.patientProfile.id) {
      throw new ApiError(
        404,
        "Medical record not found in your account",
        "RECORD_NOT_FOUND",
      );
    }
    blockchainRecordId = rec.blockchainRecordId;
  }

  const expiresAt = computeExpiryDate(input.durationDays);
  const chainConfigured = blockchainService.isConfigured();

  const grant = await createDirectAccessGrantTx({
    patientId: requester.patientProfile.id,
    patientUserId: requester.id,
    patientName: requester.fullName,
    doctorId: doctor.id,
    doctorUserId: doctor.userId,
    scope: input.scope,
    recordId: input.recordId ?? null,
    expiresAt,
    initialGrantStatus: chainConfigured
      ? AccessGrantStatus.PENDING_CHAIN
      : AccessGrantStatus.ACTIVE,
  });

  if (chainConfigured) {
    const synced = await syncGrantToBlockchain({
      grantId: grant.id,
      actorId: requester.id,
      patientOpaqueId: requester.patientProfile.opaqueId,
      doctorId: doctor.id,
      blockchainRecordId,
      expiresAt,
    });
    if (synced) return synced;
  }

  return grant;
}

export async function revokeAccessGrant(
  grantId: string,
  requester: AuthenticatedUser,
) {
  if (requester.role !== UserRole.PATIENT || !requester.patientProfile) {
    throw new ApiError(403, "Only patients can revoke access grants", "FORBIDDEN");
  }

  const existing = await findAccessGrantById(grantId);
  if (!existing) {
    throw new ApiError(404, "Access grant not found", "ACCESS_GRANT_NOT_FOUND");
  }

  if (existing.patientId !== requester.patientProfile.id) {
    throw new ApiError(
      403,
      "You cannot revoke another patient's access grant",
      "FORBIDDEN",
    );
  }

  if (existing.status === AccessGrantStatus.REVOKED) {
    throw new ApiError(
      409,
      "Access grant is already revoked",
      "ALREADY_REVOKED",
    );
  }

  let revokeTxHash: string | undefined;
  if (blockchainService.isConfigured() && existing.blockchainTxHash) {
    const chainResult = await blockchainService.revokeAccess({
      patientOpaqueId: existing.patient.opaqueId,
      doctorId: existing.doctorId,
      blockchainRecordId: existing.record?.blockchainRecordId ?? null,
    });
    if (chainResult.status === "CONFIRMED") {
      revokeTxHash = chainResult.txHash;
    }
  }

  return revokeAccessGrantTx({
    grantId: existing.id,
    patientUserId: requester.id,
    patientName: requester.fullName,
    doctorUserId: existing.doctor.userId,
    revokeTxHash,
  });
}
