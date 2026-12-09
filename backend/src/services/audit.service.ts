import { UserRole, type Prisma } from "../generated/prisma/client.js";
import { queryAuditLogs } from "../repositories/audit.repository.js";
import type { AuthenticatedUser } from "../types/express.d.ts";

export async function getScopedAuditLogs(
  requester: AuthenticatedUser,
  filters: {
    page: number;
    limit: number;
    action?: string;
    resourceType?: string;
  },
) {
  const baseFilter: Prisma.AuditLogWhereInput = {
    ...(filters.action ? { action: filters.action } : {}),
    ...(filters.resourceType ? { resourceType: filters.resourceType } : {}),
  };

  let scopeFilter: Prisma.AuditLogWhereInput;

  if (requester.role === UserRole.HOSPITAL_ADMIN && requester.hospitalAdminProfile) {
    scopeFilter = {
      OR: [
        { hospitalId: requester.hospitalAdminProfile.hospitalId },
        { actorId: requester.id },
      ],
    };
  } else {
    scopeFilter = { actorId: requester.id };
  }

  return queryAuditLogs({
    where: {
      AND: [baseFilter, scopeFilter],
    },
    page: filters.page,
    limit: filters.limit,
  });
}
