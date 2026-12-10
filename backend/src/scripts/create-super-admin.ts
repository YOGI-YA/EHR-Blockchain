import "dotenv/config";
import { prisma } from "../config/prisma.js";
import { UserRole } from "../generated/prisma/client.js";
import { hashPassword } from "../utils/password.js";

async function main() {
  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD;
  const fullName =
    process.env.SUPER_ADMIN_NAME?.trim() || "Platform Super Admin";

  if (!email || !password || password.length < 12) {
    throw new Error(
      "SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD (min 12 chars) must be set in environment.",
    );
  }

  const passwordHash = await hashPassword(password);

  const user = await prisma.user.upsert({
    where: { email },
    update: {
      fullName,
      passwordHash,
      role: UserRole.SUPER_ADMIN,
      isActive: true,
      activatedAt: new Date(),
    },
    create: {
      fullName,
      email,
      passwordHash,
      role: UserRole.SUPER_ADMIN,
      isActive: true,
      activatedAt: new Date(),
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      role: true,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      action: "SUPER_ADMIN_BOOTSTRAPPED",
      resourceType: "USER",
      resourceId: user.id,
    },
  });

  console.log(`Super Admin ready: ${user.email} (${user.id})`);
}

main()
  .catch((err) => {
    console.error("Bootstrap failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
