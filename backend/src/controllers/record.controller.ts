import type { Request, Response, NextFunction } from "express";
import {
  downloadAuthorizedRecord,
  getAuthorizedRecordMetadata,
  listAuthorizedRecords,
  retryRecordAnchoring,
  uploadMedicalRecord,
  verifyRecordIntegrity,
} from "../services/record.service.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { uploadRecordSchema } from "../validators/record.validator.js";

export const uploadRecordController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.file) {
      return next(
        new ApiError(400, "Medical document file is required", "FILE_REQUIRED"),
      );
    }

    const parsed = uploadRecordSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => ({
        location: "body" as const,
        field: issue.path.join(".") || "body",
        message: issue.message,
      }));
      return next(
        new ApiError(400, "Validation failed", "VALIDATION_ERROR", details),
      );
    }

    const record = await uploadMedicalRecord({
      requester: req.auth!.user,
      patientId: parsed.data.patientId,
      title: parsed.data.title,
      recordType: parsed.data.recordType,
      file: req.file,
    });

    res.status(201).json(
      new ApiResponse({
        statusCode: 201,
        message: "Medical record encrypted and stored successfully",
        data: { record },
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const listRecordsController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const query = req.validated!.query as {
      page: number;
      limit: number;
      patientId?: string;
      recordType?: string;
    };
    const data = await listAuthorizedRecords(req.auth!.user, query);
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Medical records fetched successfully",
        data,
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const getRecordByIdController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { id } = req.validated!.params as { id: string };
    const record = await getAuthorizedRecordMetadata(id, req.auth!.user);
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Medical record fetched successfully",
        data: { record },
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const verifyRecordController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { id } = req.validated!.params as { id: string };
    const verification = await verifyRecordIntegrity(id, req.auth!.user);
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Record integrity check completed",
        data: { verification },
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const downloadRecordController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { id } = req.validated!.params as { id: string };
    const result = await downloadAuthorizedRecord(id, req.auth!.user);

    res.setHeader("Content-Type", result.mimeType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${result.fileName}"`,
    );
    res.setHeader("X-Content-SHA256", result.sha256Hash);
    res.setHeader("X-Integrity-Status", result.integrityStatus);
    res.status(200).send(result.buffer);
  } catch (error) {
    next(error);
  }
};

export const anchorRecordController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { id } = req.validated!.params as { id: string };
    const record = await retryRecordAnchoring(id, req.auth!.user);
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Medical record anchored on blockchain",
        data: { record },
      }),
    );
  } catch (error) {
    next(error);
  }
};
