import type { Request, Response, NextFunction } from "express";
import type {
  AccessGrantStatus,
  AccessRequestStatus,
} from "../generated/prisma/client.js";
import {
  approveAccessRequest,
  createAccessRequest,
  createDirectAccessGrant,
  listScopedAccessGrants,
  listScopedAccessRequests,
  rejectAccessRequest,
  revokeAccessGrant,
} from "../services/access.service.js";
import { ApiResponse } from "../utils/ApiResponse.js";

export const createAccessRequestController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const accessRequest = await createAccessRequest(req.auth!.user, req.body);
    res.status(201).json(
      new ApiResponse({
        statusCode: 201,
        message: "Access request submitted successfully",
        data: { accessRequest },
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const listAccessRequestsController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const query = req.validated!.query as {
      page: number;
      limit: number;
      status?: AccessRequestStatus;
    };
    const data = await listScopedAccessRequests(req.auth!.user, query);
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Access requests fetched successfully",
        data,
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const approveAccessRequestController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { id } = req.validated!.params as { id: string };
    const result = await approveAccessRequest(id, req.auth!.user, req.body);
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Access request approved",
        data: result,
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const rejectAccessRequestController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { id } = req.validated!.params as { id: string };
    const accessRequest = await rejectAccessRequest(
      id,
      req.auth!.user,
      req.body,
    );
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Access request rejected",
        data: { accessRequest },
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const listAccessGrantsController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const query = req.validated!.query as {
      page: number;
      limit: number;
      status?: AccessGrantStatus;
    };
    const data = await listScopedAccessGrants(req.auth!.user, query);
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Access grants fetched successfully",
        data,
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const createAccessGrantController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const grant = await createDirectAccessGrant(req.auth!.user, req.body);
    res.status(201).json(
      new ApiResponse({
        statusCode: 201,
        message: "Access grant created successfully",
        data: { grant },
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const revokeAccessGrantController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { id } = req.validated!.params as { id: string };
    const grant = await revokeAccessGrant(id, req.auth!.user);
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Access grant revoked successfully",
        data: { grant },
      }),
    );
  } catch (error) {
    next(error);
  }
};
