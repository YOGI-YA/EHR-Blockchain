import "express";
import type {
  DoctorVerificationStatus,
  HospitalVerificationStatus,
  UserRole,
} from "../generated/prisma/client.js";

export interface AuthenticatedUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  patientProfile: {
    id: string;
    opaqueId: string;
  } | null;
  doctorProfile: {
    id: string;
    hospitalId: string;
    specialization: string;
    licenseNumber: string;
    verificationStatus: DoctorVerificationStatus;
    canUploadRecords: boolean;
    hospital: {
      id: string;
      name: string;
      verificationStatus: HospitalVerificationStatus;
    };
  } | null;
  hospitalAdminProfile: {
    id: string;
    hospitalId: string;
    hospital: {
      id: string;
      name: string;
      verificationStatus: HospitalVerificationStatus;
    };
  } | null;
}

declare global {
  namespace Express {
    interface Request {
      validated?: {
        body?: unknown;
        params?: Record<string, unknown>;
        query?: Record<string, unknown>;
      };
      auth?: {
        user: AuthenticatedUser;
        sessionId: string;
        csrfToken: string;
      };
    }
  }
}

export {};
