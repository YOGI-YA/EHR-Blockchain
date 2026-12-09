import type { Request, Response, NextFunction } from "express";
import type { ZodType } from "zod";
import { ApiError } from "../utils/ApiError.js";

export interface ValidationSchemas {
  body?: ZodType;
  params?: ZodType;
  query?: ZodType;
}

interface ValidationDetail {
  location: "body" | "params" | "query";
  field: string;
  message: string;
}

function isValidationSchemas(
  input: ZodType | ValidationSchemas,
): input is ValidationSchemas {
  return !("safeParse" in input);
}

/**
 * Validates request body, params, and/or query against Zod schemas.
 * Stores parsed results on `req.validated` (and updates `req.body` for body schemas)
 * without mutating Express 5's read-only `req.query` getter.
 */
export const validate = (schemaOrSchemas: ZodType | ValidationSchemas) => {
  const schemas: ValidationSchemas = isValidationSchemas(schemaOrSchemas)
    ? schemaOrSchemas
    : { body: schemaOrSchemas };

  return (req: Request, _res: Response, next: NextFunction): void => {
    const details: ValidationDetail[] = [];
    const validated: NonNullable<Request["validated"]> = {
      ...(req.validated ?? {}),
    };

    if (schemas.params) {
      const result = schemas.params.safeParse(req.params ?? {});
      if (!result.success) {
        for (const issue of result.error.issues) {
          details.push({
            location: "params",
            field: issue.path.join(".") || "params",
            message: issue.message,
          });
        }
      } else {
        validated.params = result.data as Record<string, unknown>;
      }
    }

    if (schemas.query) {
      const result = schemas.query.safeParse(req.query ?? {});
      if (!result.success) {
        for (const issue of result.error.issues) {
          details.push({
            location: "query",
            field: issue.path.join(".") || "query",
            message: issue.message,
          });
        }
      } else {
        validated.query = result.data as Record<string, unknown>;
      }
    }

    if (schemas.body) {
      const result = schemas.body.safeParse(req.body ?? {});
      if (!result.success) {
        for (const issue of result.error.issues) {
          details.push({
            location: "body",
            field: issue.path.join(".") || "body",
            message: issue.message,
          });
        }
      } else {
        req.body = result.data;
        validated.body = result.data;
      }
    }

    if (details.length > 0) {
      return next(
        new ApiError(400, "Validation failed", "VALIDATION_ERROR", details),
      );
    }

    req.validated = validated;
    next();
  };
};
