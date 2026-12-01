import { z } from "zod";

export const registerSchema = z.object({
    fullName: z.string()
    .trim()
    .min(2, "Full name must contain at least 2 charcters")
    .max(100,"Full name is too long"),
    email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Invalid email address"),
    password: z
    .string()
    .min(8, "Password must contain at least 8 charcters")
    .max(68,"Password cannot exceed 68 charcters")
    .regex(/[A-Z]/, "Must contain at least one uppercase letter")
    .regex(/[a-z]/,"Must contain at least one lowercase letter")
    .regex(/[0-9]/, "Must contain at least one number")
    .regex(/[^A-Za-z0-9]/, "Must contain at least one special charcter"),
})