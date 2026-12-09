import {
  listUserNotifications,
  markNotificationRead,
} from "../repositories/notification.repository.js";
import { ApiError } from "../utils/ApiError.js";

export async function getMyNotifications(
  userId: string,
  page: number,
  limit: number,
) {
  return listUserNotifications({ recipientId: userId, page, limit });
}

export async function readMyNotification(
  notificationId: string,
  userId: string,
) {
  const result = await markNotificationRead(notificationId, userId);
  if (result.status === "NOT_FOUND") {
    throw new ApiError(404, "Notification not found", "NOTIFICATION_NOT_FOUND");
  }
  if (result.status === "FORBIDDEN") {
    throw new ApiError(
      403,
      "You cannot modify another user's notification",
      "FORBIDDEN",
    );
  }
  return result.notification;
}
