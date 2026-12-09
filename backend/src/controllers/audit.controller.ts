import type { Request, Response, NextFunction } from "express";
import { getScopedAuditLogs } from "../services/audit.service.js";
import { ApiResponse } from "../utils/ApiResponse.js";

export const listAuditLogsController = async (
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
    const data = await getScopedAuditLogs(req.auth!.user, query);
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Audit logs fetched successfully",
        data,
      }),
    );
  } catch (error) {
    next(error);
  }
};
