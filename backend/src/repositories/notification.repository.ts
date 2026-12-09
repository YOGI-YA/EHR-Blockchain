import { prisma } from "../config/prisma.js";

export async function listUserNotifications(options: {
  recipientId: string;
  page: number;
  limit: number;
}) {
  const skip = (options.page - 1) * options.limit;
  const [items, total, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: { recipientId: options.recipientId },
      orderBy: { createdAt: "desc" },
      skip,
      take: options.limit,
    }),
    prisma.notification.count({
      where: { recipientId: options.recipientId },
    }),
    prisma.notification.count({
      where: { recipientId: options.recipientId, isRead: false },
    }),
  ]);

  return {
    items,
    unreadCount,
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / options.limit)),
    },
  };
}

export async function markNotificationRead(
  notificationId: string,
  recipientId: string,
) {
  const existing = await prisma.notification.findUnique({
    where: { id: notificationId },
  });

  if (!existing) return { status: "NOT_FOUND" as const };
  if (existing.recipientId !== recipientId) {
    return { status: "FORBIDDEN" as const };
  }

  const updated = await prisma.notification.update({
    where: { id: notificationId },
    data: { isRead: true },
  });

  return { status: "OK" as const, notification: updated };
}
