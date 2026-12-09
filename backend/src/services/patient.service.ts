import { UserRole } from "../generated/prisma/client.js";
import {
  findPatientByIdWithGrantCheck,
  getPatientDashboardSummary,
  updatePatientProfileByUserId,
} from "../repositories/patient.repository.js";
import type { AuthenticatedUser } from "../types/express.d.ts";
import { ApiError } from "../utils/ApiError.js";

export async function getOwnPatientDashboard(userId: string) {
  const summary = await getPatientDashboardSummary(userId);
  if (!summary) {
    throw new ApiError(404, "Patient profile not found", "PROFILE_NOT_FOUND");
  }
  return summary;
}

export async function updateOwnPatientProfile(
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
  return updatePatientProfileByUserId(userId, data);
}

export async function getAuthorizedPatientById(
  patientId: string,
  requester: AuthenticatedUser,
) {
  if (requester.role === UserRole.PATIENT) {
    if (requester.patientProfile?.id !== patientId) {
      throw new ApiError(
        403,
        "You can only access your own patient profile",
        "FORBIDDEN",
      );
    }
    const { profile } = await findPatientByIdWithGrantCheck(patientId);
    if (!profile) {
      throw new ApiError(404, "Patient profile not found", "PROFILE_NOT_FOUND");
    }
    return profile;
  }

  if (requester.role === UserRole.DOCTOR) {
    if (!requester.doctorProfile) {
      throw new ApiError(403, "Doctor profile required", "FORBIDDEN");
    }
    const { profile, hasGrant } = await findPatientByIdWithGrantCheck(
      patientId,
      requester.doctorProfile.id,
    );
    if (!profile || !hasGrant) {
      throw new ApiError(
        403,
        "You do not have active access permission for this patient",
        "ACCESS_DENIED",
      );
    }
    return profile;
  }

  throw new ApiError(
    403,
    "Hospital administrators do not have direct access to patient medical profiles",
    "FORBIDDEN",
  );
}
