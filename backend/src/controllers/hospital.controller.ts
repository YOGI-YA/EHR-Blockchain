import type { Request, Response, NextFunction } from "express";
import {
  getHospitalDetails,
  getHospitalDoctorsByAdmin,
  getHospitalsDirectory,
  provisionHospitalDoctor,
  reissueHospitalDoctorInvite,
  submitHospitalApplication,
  updateDoctorStatusByAdmin,
  updateHospitalByAdmin,
} from "../services/hospital.service.js";
import { ApiResponse } from "../utils/ApiResponse.js";

export const applyHospitalController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const result = await submitHospitalApplication(req.body);
    res.status(201).json(
      new ApiResponse({
        statusCode: 201,
        message:
          "Hospital onboarding application submitted. Awaiting platform verification.",
        data: result,
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const listHospitalsController = async (
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const hospitals = await getHospitalsDirectory();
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

export const getHospitalByIdController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { id } = req.validated!.params as { id: string };
    const hospital = await getHospitalDetails(id, req.auth!.user);
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Hospital details fetched successfully",
        data: { hospital },
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const updateHospitalController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { id } = req.validated!.params as { id: string };
    const hospital = await updateHospitalByAdmin(id, req.auth!.user, req.body);
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Hospital updated successfully",
        data: { hospital },
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const listHospitalDoctorsController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { id } = req.validated!.params as { id: string };
    const doctors = await getHospitalDoctorsByAdmin(id, req.auth!.user);
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Hospital doctors fetched successfully",
        data: { doctors },
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const createHospitalDoctorController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { id } = req.validated!.params as { id: string };
    const result = await provisionHospitalDoctor(id, req.auth!.user, req.body);
    res.status(201).json(
      new ApiResponse({
        statusCode: 201,
        message: "Doctor provisioned and activation invitation issued",
        data: result,
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const reissueHospitalDoctorInviteController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { id, doctorId } = req.validated!.params as {
      id: string;
      doctorId: string;
    };
    const result = await reissueHospitalDoctorInvite(
      id,
      doctorId,
      req.auth!.user,
    );
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Doctor activation invitation reissued",
        data: result,
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const updateHospitalDoctorStatusController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { id, doctorId } = req.validated!.params as {
      id: string;
      doctorId: string;
    };
    const doctor = await updateDoctorStatusByAdmin(
      id,
      doctorId,
      req.auth!.user,
      req.body,
    );
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Doctor status updated successfully",
        data: { doctor },
      }),
    );
  } catch (error) {
    next(error);
  }
};
