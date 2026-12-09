import { z } from "zod";
import { paginationQuerySchema } from "./ehr.validator.js";

export const uploadRecordSchema = z.object({
  patientId: z.string().uuid("Invalid patient ID"),
  title: z.string().trim().min(2, "Title is too short").max(160),
  recordType: z.enum([
    "LAB_REPORT",
    "PRESCRIPTION",
    "IMAGING",
    "DISCHARGE_SUMMARY",
    "GENERAL",
  ]),
});

export const listRecordsQuerySchema = paginationQuerySchema.extend({
  patientId: z.string().uuid("Invalid patient ID").optional(),
  recordType: z.string().trim().min(1).max(64).optional(),
});
