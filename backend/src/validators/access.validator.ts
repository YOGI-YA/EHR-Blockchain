import { z } from "zod";
import {
  AccessGrantStatus,
  AccessRequestStatus,
  AccessScope,
} from "../generated/prisma/client.js";
import { paginationQuerySchema } from "./ehr.validator.js";

export const createAccessRequestSchema = z
  .object({
    patientId: z.string().uuid("Invalid patient ID"),
    scope: z.nativeEnum(AccessScope).default(AccessScope.ALL_RECORDS),
    recordId: z.string().uuid("Invalid record ID").optional(),
    purpose: z
      .string()
      .trim()
      .min(5, "Purpose must be at least 5 characters")
      .max(300),
    requestedDurationDays: z.coerce.number().int().min(1).max(365).default(30),
  })
  .refine(
    (data) =>
      data.scope !== AccessScope.SPECIFIC_RECORD || Boolean(data.recordId),
    {
      message: "recordId is required when scope is SPECIFIC_RECORD",
      path: ["recordId"],
    },
  );

export const decideAccessRequestSchema = z.object({
  decisionNote: z.string().trim().max(300).optional(),
  durationDays: z.coerce.number().int().min(1).max(365).optional(),
});

export const createAccessGrantSchema = z
  .object({
    doctorId: z.string().uuid("Invalid doctor ID"),
    scope: z.nativeEnum(AccessScope).default(AccessScope.ALL_RECORDS),
    recordId: z.string().uuid("Invalid record ID").optional(),
    durationDays: z.coerce.number().int().min(1).max(365).default(30),
  })
  .refine(
    (data) =>
      data.scope !== AccessScope.SPECIFIC_RECORD || Boolean(data.recordId),
    {
      message: "recordId is required when scope is SPECIFIC_RECORD",
      path: ["recordId"],
    },
  );

export const listAccessRequestsQuerySchema = paginationQuerySchema.extend({
  status: z.nativeEnum(AccessRequestStatus).optional(),
});

export const listAccessGrantsQuerySchema = paginationQuerySchema.extend({
  status: z.nativeEnum(AccessGrantStatus).optional(),
});
