import { DoctorVerificationStatus } from "../generated/prisma/client.js";
import {
  getDoctorDashboardSummary,
  listAccessiblePatientsForDoctor,
  listVerifiedDoctors,
} from "../repositories/doctor.repository.js";
import { findPatientByExactIdentifier } from "../repositories/patient.repository.js";
import type { AuthenticatedUser } from "../types/express.d.ts";
import { ApiError } from "../utils/ApiError.js";

export async function getOwnDoctorDashboard(userId: string) {
  const summary = await getDoctorDashboardSummary(userId);
  if (!summary) {
    throw new ApiError(404, "Doctor profile not found", "PROFILE_NOT_FOUND");
  }
  return summary;
}

export async function getDoctorAccessiblePatients(requester: AuthenticatedUser) {
  if (!requester.doctorProfile) {
    throw new ApiError(403, "Doctor profile required", "FORBIDDEN");
  }
  return listAccessiblePatientsForDoctor(requester.doctorProfile.id);
}

export async function searchPatientByIdentifier(
  identifier: string,
  requester: AuthenticatedUser,
) {
  if (
    requester.doctorProfile &&
    requester.doctorProfile.verificationStatus !==
      DoctorVerificationStatus.VERIFIED
  ) {
    throw new ApiError(
      403,
      "Only verified doctors may search for patients",
      "DOCTOR_NOT_VERIFIED",
    );
  }

  const patient = await findPatientByExactIdentifier(identifier);
  if (!patient) {
    throw new ApiError(
      404,
      "No matching patient found for that identifier",
      "PATIENT_NOT_FOUND",
    );
  }

  return {
    patientId: patient.id,
    opaqueId: patient.opaqueId,
    fullName: patient.user.fullName,
    email: patient.user.email,
  };
}

export async function getVerifiedDoctorsDirectory() {
  return listVerifiedDoctors();
}
