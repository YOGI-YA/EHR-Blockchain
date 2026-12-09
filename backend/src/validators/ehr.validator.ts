import { z } from "zod";
import {
  DoctorVerificationStatus,
  HospitalVerificationStatus,
} from "../generated/prisma/client.js";

const ethAddressRegex = /^0x[a-fA-F0-9]{40}$/;

export const uuidParamSchema = z.object({
  id: z.string().uuid("Invalid resource ID"),
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const updatePatientProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  dateOfBirth: z.coerce.date().optional(),
  gender: z.string().trim().min(1).max(32).optional(),
  bloodGroup: z
    .enum(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"])
    .optional(),
  phone: z.string().trim().min(7).max(20).optional(),
  emergencyContact: z.string().trim().min(7).max(120).optional(),
});

export const updateHospitalSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  address: z.string().trim().min(5).max(300).optional(),
  contactEmail: z.string().trim().toLowerCase().email().optional(),
  contactPhone: z.string().trim().min(7).max(20).optional(),
  walletAddress: z
    .string()
    .trim()
    .regex(ethAddressRegex, "Invalid Ethereum wallet address")
    .optional(),
});

export const hospitalApplicationSchema = z.object({
  hospitalName: z.string().trim().min(2).max(150),
  registrationCode: z.string().trim().min(3).max(64),
  address: z.string().trim().min(5).max(300),
  contactEmail: z.string().trim().toLowerCase().email(),
  contactPhone: z.string().trim().min(7).max(20),
  walletAddress: z
    .string()
    .trim()
    .regex(ethAddressRegex, "Invalid Ethereum wallet address")
    .optional(),
  adminFullName: z.string().trim().min(2).max(100),
  adminEmail: z.string().trim().toLowerCase().email(),
});

export const verifyHospitalSchema = z.object({
  verificationStatus: z.nativeEnum(HospitalVerificationStatus),
});

export const createHospitalDoctorSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email(),
  specialization: z.string().trim().min(2).max(100),
  licenseNumber: z.string().trim().min(4).max(64),
  walletAddress: z
    .string()
    .trim()
    .regex(ethAddressRegex, "Invalid Ethereum wallet address")
    .optional(),
  canUploadRecords: z.boolean().default(true),
});

export const updateDoctorStatusSchema = z.object({
  verificationStatus: z.nativeEnum(DoctorVerificationStatus).optional(),
  canUploadRecords: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const searchPatientQuerySchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, "Search identifier must be at least 3 characters")
    .max(120),
});

export const auditLogQuerySchema = paginationQuerySchema.extend({
  action: z.string().trim().min(1).max(64).optional(),
  resourceType: z.string().trim().min(1).max(64).optional(),
});
