import { z } from "zod";

const strongPasswordSchema = z
  .string()
  .min(8, "Password must contain at least 8 characters")
  .max(68, "Password cannot exceed 68 characters")
  .regex(/[A-Z]/, "Must contain at least one uppercase letter")
  .regex(/[a-z]/, "Must contain at least one lowercase letter")
  .regex(/[0-9]/, "Must contain at least one number")
  .regex(/[^A-Za-z0-9]/, "Must contain at least one special character");

export const registerSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must contain at least 2 characters")
    .max(100, "Full name is too long"),
  email: z.string().trim().toLowerCase().email("Invalid email address"),
  password: strongPasswordSchema,
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Invalid email address"),
  password: z
    .string()
    .min(1, "Password is required")
    .max(68, "Password cannot exceed 68 characters"),
});

export const acceptInviteSchema = z.object({
  token: z.string().trim().min(32, "Invalid activation token").max(256),
  password: strongPasswordSchema,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;
