import type { Request, Response, NextFunction } from "express";
import {
  getMyNotifications,
  readMyNotification,
} from "../services/notification.service.js";
import { ApiResponse } from "../utils/ApiResponse.js";

export const listNotificationsController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { page, limit } = req.validated!.query as {
      page: number;
      limit: number;
    };
    const data = await getMyNotifications(req.auth!.user.id, page, limit);
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Notifications fetched successfully",
        data,
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const markNotificationReadController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { id } = req.validated!.params as { id: string };
    const notification = await readMyNotification(id, req.auth!.user.id);
    res.status(200).json(
      new ApiResponse({
        statusCode: 200,
        message: "Notification marked as read",
        data: { notification },
      }),
    );
  } catch (error) {
    next(error);
  }
};
