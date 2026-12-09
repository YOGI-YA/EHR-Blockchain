import type { Request, Response, NextFunction } from "express";
import {
  getAuthorizedPatientById,
  getOwnPatientDashboard,
  updateOwnPatientProfile,
} from "../services/patient.service.js";
import { ApiResponse } from "../utils/ApiResponse.js";

export const getMyPatientProfileController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const data = await getOwnPatientDashboard(req.auth!.user.id);
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Patient dashboard loaded successfully",
        data,
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const updateMyPatientProfileController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const profile = await updateOwnPatientProfile(
      req.auth!.user.id,
      req.body,
    );
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Patient profile updated successfully",
        data: { profile },
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const getPatientByIdController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { id } = req.validated!.params as { id: string };
    const profile = await getAuthorizedPatientById(id, req.auth!.user);
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Patient profile fetched successfully",
        data: { profile },
      }),
    );
  } catch (error) {
    next(error);
  }
};
