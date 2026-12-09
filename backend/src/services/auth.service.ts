import { env } from "../config/env.js";
import { HospitalVerificationStatus } from "../generated/prisma/client.js";
import { ApiError } from "../utils/ApiError.js";
import { hashPassword, verifyPassword } from "../utils/password.js";
import {
  generateOpaqueToken,
  getSessionExpiresAt,
  hashSessionToken,
} from "../utils/session.js";
import {
  acceptInvitationTx,
  createAuditLogEntry,
  createPatientAccount,
  createSessionRecord,
  findInvitationByTokenHash,
  findUserByEmail,
  recordFailedLoginAttempt,
  resetFailedLoginAttempts,
  revokeSessionById,
} from "../repositories/user.repository.js";
import type {
  AcceptInviteInput,
  LoginInput,
  RegisterInput,
} from "../validators/auth.validator.js";

// Used to keep login response timing uniform when an email does not exist.
const DUMMY_ARGON2_HASH =
  "$argon2id$v=19$m=65536,t=3,p=1$c29tZXNhbHR2YWx1ZTEyMw$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

export async function registerPatient(
  input: RegisterInput,
  meta: { ipAddress?: string; userAgent?: string },
) {
  const existing = await findUserByEmail(input.email);
  if (existing) {
    throw new ApiError(
      409,
      "An account with this email already exists",
      "EMAIL_ALREADY_EXISTS",
    );
  }

  const passwordHash = await hashPassword(input.password);

  let user;
  try {
    user = await createPatientAccount({
      fullName: input.fullName,
      email: input.email,
      passwordHash,
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ApiError(
        409,
        "An account with this email already exists",
        "EMAIL_ALREADY_EXISTS",
      );
    }
    throw error;
  }

  const sessionToken = generateOpaqueToken(32);
  const csrfToken = generateOpaqueToken(24);
  const expiresAt = getSessionExpiresAt();

  await createSessionRecord({
    userId: user.id,
    tokenHash: hashSessionToken(sessionToken),
    csrfToken,
    expiresAt,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return {
    user,
    sessionToken,
    csrfToken,
    expiresAt,
  };
}

export async function loginUser(
  input: LoginInput,
  meta: { ipAddress?: string; userAgent?: string },
) {
  const record = await findUserByEmail(input.email);

  if (!record) {
    await verifyPassword(DUMMY_ARGON2_HASH, input.password).catch(() => false);
    throw new ApiError(401, "Invalid email or password", "INVALID_CREDENTIALS");
  }

  if (record.lockedUntil && record.lockedUntil > new Date()) {
    throw new ApiError(
      423,
      "Account temporarily locked due to repeated failed login attempts. Try again later.",
      "ACCOUNT_LOCKED",
    );
  }

  if (!record.passwordHash) {
    await verifyPassword(DUMMY_ARGON2_HASH, input.password).catch(() => false);
    throw new ApiError(
      403,
      "Account activation pending. Please set your password using your invitation link.",
      "ACCOUNT_NOT_ACTIVATED",
    );
  }

  const isValidPassword = await verifyPassword(
    record.passwordHash,
    input.password,
  );
  if (!isValidPassword) {
    const nextAttempts = record.failedLoginAttempts + 1;
    const lockedUntil =
      nextAttempts >= env.LOGIN_MAX_ATTEMPTS
        ? new Date(Date.now() + env.LOGIN_LOCKOUT_MINUTES * 60_000)
        : null;
    await recordFailedLoginAttempt(record.id, nextAttempts, lockedUntil);
    throw new ApiError(401, "Invalid email or password", "INVALID_CREDENTIALS");
  }

  if (!record.isActive) {
    throw new ApiError(
      403,
      "This account has been deactivated",
      "ACCOUNT_DISABLED",
    );
  }

  const hospitalStatus =
    record.doctorProfile?.hospital.verificationStatus ??
    record.hospitalAdminProfile?.hospital.verificationStatus;
  if (hospitalStatus === HospitalVerificationStatus.SUSPENDED) {
    throw new ApiError(
      403,
      "Your affiliated hospital is currently suspended",
      "HOSPITAL_SUSPENDED",
    );
  }

  if (record.failedLoginAttempts > 0 || record.lockedUntil) {
    await resetFailedLoginAttempts(record.id);
  }

  const sessionToken = generateOpaqueToken(32);
  const csrfToken = generateOpaqueToken(24);
  const expiresAt = getSessionExpiresAt();

  const session = await createSessionRecord({
    userId: record.id,
    tokenHash: hashSessionToken(sessionToken),
    csrfToken,
    expiresAt,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  await createAuditLogEntry({
    actorId: record.id,
    action: "USER_LOGGED_IN",
    resourceType: "SESSION",
    resourceId: session.id,
  });

  const {
    passwordHash: _omitted,
    failedLoginAttempts: _f,
    lockedUntil: _l,
    activatedAt: _a,
    ...safeUser
  } = record;

  return {
    user: safeUser,
    sessionToken,
    csrfToken,
    expiresAt,
  };
}

export async function acceptInvitation(input: AcceptInviteInput) {
  const tokenHash = hashSessionToken(input.token);
  const invitation = await findInvitationByTokenHash(tokenHash);

  if (!invitation || invitation.usedAt !== null) {
    throw new ApiError(
      400,
      "Invitation link is invalid or has already been used",
      "INVALID_INVITATION",
    );
  }

  if (invitation.expiresAt <= new Date()) {
    throw new ApiError(
      400,
      "Invitation link has expired. Ask your administrator to reissue an invite.",
      "INVITATION_EXPIRED",
    );
  }

  const passwordHash = await hashPassword(input.password);
  return acceptInvitationTx({
    invitationId: invitation.id,
    userId: invitation.userId,
    passwordHash,
  });
}

export async function logoutSession(sessionId: string, userId: string) {
  await revokeSessionById(sessionId, userId);
}
