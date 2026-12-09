import type { Request, Response, NextFunction } from "express";
import {
  getDoctorAccessiblePatients,
  getOwnDoctorDashboard,
  getVerifiedDoctorsDirectory,
  searchPatientByIdentifier,
} from "../services/doctor.service.js";
import { ApiResponse } from "../utils/ApiResponse.js";

export const getMyDoctorProfileController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const data = await getOwnDoctorDashboard(req.auth!.user.id);
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Doctor dashboard loaded successfully",
        data,
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const getDoctorPatientsController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const patients = await getDoctorAccessiblePatients(req.auth!.user);
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Accessible patients fetched successfully",
        data: { patients },
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const searchPatientController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { identifier } = req.validated!.query as { identifier: string };
    const patient = await searchPatientByIdentifier(identifier, req.auth!.user);
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Patient located",
        data: { patient },
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const listVerifiedDoctorsController = async (
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const doctors = await getVerifiedDoctorsDirectory();
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Verified doctors fetched successfully",
        data: { doctors },
      }),
    );
  } catch (error) {
    next(error);
  }
};
