import type { Request, Response, NextFunction } from "express";
import type { HospitalVerificationStatus } from "../generated/prisma/client.js";
import {
  getAdminHospitalsList,
  getPlatformAuditLogs,
  onboardHospitalBySuperAdmin,
  verifyOrSuspendHospital,
} from "../services/admin.service.js";
import { ApiResponse } from "../utils/ApiResponse.js";

export const listAdminHospitalsController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const status = req.validated?.query?.status as
      | HospitalVerificationStatus
      | undefined;
    const hospitals = await getAdminHospitalsList(status);
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Hospitals fetched successfully",
        data: { hospitals },
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const onboardHospitalController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const result = await onboardHospitalBySuperAdmin(
      req.auth!.user.id,
      req.body,
    );
    res.status(201).json(
      new ApiResponse({
        statusCode: 201,
        message: "Hospital onboarded and administrator invited",
        data: result,
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const verifyHospitalController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { id } = req.validated!.params as { id: string };
    const { verificationStatus } = req.body as {
      verificationStatus: HospitalVerificationStatus;
    };
    const result = await verifyOrSuspendHospital(
      id,
      req.auth!.user.id,
      verificationStatus,
    );
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: `Hospital status updated to ${verificationStatus}`,
        data: result,
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const listPlatformAuditLogsController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const query = req.validated!.query as {
      page: number;
      limit: number;
      action?: string;
      resourceType?: string;
    };
    const data = await getPlatformAuditLogs(query);
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Platform audit logs fetched successfully",
        data,
      }),
    );
  } catch (error) {
    next(error);
  }
};
