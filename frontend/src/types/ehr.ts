export type UserRole =
  | "PATIENT"
  | "DOCTOR"
  | "HOSPITAL_ADMIN"
  | "SUPER_ADMIN";

export type HospitalVerificationStatus = "PENDING" | "VERIFIED" | "SUSPENDED";

export type DoctorVerificationStatus = "PENDING" | "VERIFIED" | "SUSPENDED";

export type RecordType =
  | "LAB_REPORT"
  | "PRESCRIPTION"
  | "IMAGING"
  | "DISCHARGE_SUMMARY"
  | "GENERAL";

export type RecordStatus =
  | "PENDING_CHAIN"
  | "ACTIVE"
  | "CHAIN_FAILED"
  | "ARCHIVED";

export type IntegrityStatus =
  | "VERIFIED"
  | "VERIFICATION_FAILED"
  | "VERIFICATION_UNAVAILABLE";

export type AccessScope = "ALL_RECORDS" | "SPECIFIC_RECORD";

export type AccessRequestStatus =
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "CANCELLED";

export type AccessGrantStatus =
  | "PENDING_CHAIN"
  | "ACTIVE"
  | "REVOKED"
  | "EXPIRED"
  | "CHAIN_FAILED";

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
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
  } | null;
  hospitalAdminProfile: {
    id: string;
    hospitalId: string;
  } | null;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface MedicalRecordDto {
  id: string;
  patientId: string;
  hospitalId: string;
  uploadedById: string;
  title: string;
  recordType: RecordType;
  originalFileName: string;
  mimeType: string;
  fileSizeBytes: number;
  storageProvider: string;
  ipfsCid: string | null;
  sha256Hash: string;
  blockchainRecordId: string;
  blockchainTxHash: string | null;
  status: RecordStatus;
  createdAt: string;
  updatedAt: string;
  hospital: {
    id: string;
    name: string;
    registrationCode: string;
  };
  uploadedBy: {
    id: string;
    fullName: string;
    role: UserRole;
  };
  patient: {
    id: string;
    opaqueId: string;
    user: {
      fullName: string;
    };
  };
}

export interface RecordVerificationDto {
  recordId: string;
  storageProvider: string;
  ipfsCid: string | null;
  blockchainRecordId: string;
  blockchainTxHash: string | null;
  registeredSha256: string;
  computedSha256: string | null;
  localHashMatches: boolean;
  blockchainAnchored: boolean;
  blockchainVerified: boolean;
  integrityStatus: IntegrityStatus;
  reason: string;
  verifiedAt: string;
}

export interface AccessRequestDto {
  id: string;
  patientId: string;
  doctorId: string;
  recordId: string | null;
  scope: AccessScope;
  purpose: string;
  status: AccessRequestStatus;
  requestedDurationDays: number;
  requestedAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
  patient: {
    id: string;
    opaqueId: string;
    user: { id: string; fullName: string; email: string };
  };
  doctor: {
    id: string;
    specialization: string;
    licenseNumber: string;
    user: { id: string; fullName: string; email: string };
    hospital: { id: string; name: string };
  };
  record: {
    id: string;
    title: string;
    recordType: string;
    blockchainRecordId: string;
  } | null;
}

export interface AccessGrantDto {
  id: string;
  patientId: string;
  doctorId: string;
  recordId: string | null;
  scope: AccessScope;
  status: AccessGrantStatus;
  blockchainTxHash: string | null;
  revokeTxHash: string | null;
  grantedAt: string;
  expiresAt: string;
  revokedAt: string | null;
  patient: {
    id: string;
    opaqueId: string;
    user: { id: string; fullName: string; email: string };
  };
  doctor: {
    id: string;
    specialization: string;
    licenseNumber: string;
    user: { id: string; fullName: string; email: string };
    hospital: { id: string; name: string };
  };
  record: {
    id: string;
    title: string;
    recordType: string;
    blockchainRecordId: string;
  } | null;
}

export interface AuditLogDto {
  id: string;
  actorId: string | null;
  hospitalId: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  transactionRef: string | null;
  createdAt: string;
  actor: {
    id: string;
    fullName: string;
    email: string;
    role: UserRole;
  } | null;
}

export interface NotificationDto {
  id: string;
  recipientId: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface DoctorDirectoryItem {
  id: string;
  specialization: string;
  licenseNumber: string;
  walletAddress: string | null;
  verificationStatus: DoctorVerificationStatus;
  user: {
    id: string;
    fullName: string;
    email: string;
  };
  hospital: {
    id: string;
    name: string;
    registrationCode: string;
  };
}

export interface HospitalDoctorItem {
  id: string;
  hospitalId: string;
  specialization: string;
  licenseNumber: string;
  walletAddress: string | null;
  verificationStatus: DoctorVerificationStatus;
  canUploadRecords: boolean;
  createdAt: string;
  user: {
    id: string;
    fullName: string;
    email: string;
    isActive: boolean;
    activatedAt: string | null;
  };
}

export interface HospitalDto {
  id: string;
  name: string;
  registrationCode: string;
  address: string;
  contactEmail: string;
  contactPhone: string;
  walletAddress: string | null;
  verificationStatus?: HospitalVerificationStatus;
  verifiedAt?: string | null;
  createdAt: string;
  admins?: Array<{
    id: string;
    user: {
      id: string;
      fullName: string;
      email: string;
      isActive: boolean;
      activatedAt: string | null;
    };
  }>;
  doctors?: HospitalDoctorItem[];
  _count?: {
    doctors: number;
    records: number;
  };
}
