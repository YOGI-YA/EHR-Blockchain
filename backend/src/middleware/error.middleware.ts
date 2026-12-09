import type { Request, Response, NextFunction } from "express";
import multer from "multer";
import { ApiError } from "../utils/ApiError.js";

function isMalformedJsonError(
  err: unknown,
): err is SyntaxError & { status: number } {
  return (
    err instanceof SyntaxError &&
    "status" in err &&
    (err as { status?: unknown }).status === 400 &&
    "body" in err
  );
}

export const errorMiddleware = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void => {
  let error: ApiError;

  if (err instanceof ApiError) {
    error = err;
  } else if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      error = new ApiError(
        413,
        "Uploaded file exceeds maximum allowed size",
        "FILE_TOO_LARGE",
      );
    } else {
      error = new ApiError(400, err.message, "UPLOAD_ERROR");
    }
  } else if (isMalformedJsonError(err)) {
    error = new ApiError(400, "Invalid JSON payload", "INVALID_JSON");
  } else {
    if (process.env.NODE_ENV !== "test") {
      console.error("Unhandled error:", err);
    }
    error = new ApiError(500, "Internal server error", "INTERNAL_SERVER_ERROR");
  }

  res.status(error.statusCode).json({
    success: false,
    message: error.message,
    errorCode: error.errorCode ?? "INTERNAL_SERVER_ERROR",
    ...(error.details !== undefined ? { details: error.details } : {}),
    timestamp: new Date().toISOString(),
  });
};
