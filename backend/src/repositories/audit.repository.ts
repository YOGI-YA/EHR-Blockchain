import { prisma } from "../config/prisma.js";
import type { Prisma } from "../generated/prisma/client.js";

export async function queryAuditLogs(options: {
  where: Prisma.AuditLogWhereInput;
  page: number;
  limit: number;
}) {
  const skip = (options.page - 1) * options.limit;
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      where: options.where,
      include: {
        actor: {
          select: {
            id: true,
            fullName: true,
            email: true,
            role: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: options.limit,
    }),
    prisma.auditLog.count({ where: options.where }),
  ]);

  return {
    items,
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / options.limit)),
    },
  };
}
