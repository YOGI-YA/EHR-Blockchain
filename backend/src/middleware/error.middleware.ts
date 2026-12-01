import type { Request,Response,NextFunction} from "express";
import {ApiError} from "../utils/ApiError.js";

export const errorMiddleware = (
    err: unknown,
    req: Request,
    res: Response,
    next: NextFunction,
): void => {
    const error = err instanceof ApiError
    ? err 
    :new ApiError(500, "Internal server error");

    res.status(error.statusCode).json({
        success: false,
        message: error.message,
        errorCode: error.errorCode ?? "INTERNAL_SERVER_ERROR",
        ...(error.details !==undefined ? { details:error.details}:{}),
        timestamp: new Date().toISOString(),

    })
}