import type { Request,Response,NextFunction} from "express";
import {ApiError} from "../utils/ApiError.js";
import { timeStamp } from "console";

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
        timeStamp: new Date().toISOString(),

    })
}