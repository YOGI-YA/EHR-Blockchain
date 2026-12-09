import "dotenv/config";
import { prisma } from "../src/config/prisma.js";
import {
  DoctorVerificationStatus,
  UserRole,
} from "../src/generated/prisma/client.js";
import { hashPassword } from "../src/utils/password.js";

async function main() {
  const seedPassword = process.env.SEED_DEFAULT_PASSWORD;
  if (!seedPassword || seedPassword.length < 12) {
    throw new Error(
      "SEED_DEFAULT_PASSWORD must be set in environment (min 12 chars) before seeding.",
    );
  }

  const passwordHash = await hashPassword(seedPassword);

  const cityHospital = await prisma.hospital.upsert({
    where: { registrationCode: "REG-CGH-001" },
    update: {},
    create: {
      name: "City General Hospital",
      registrationCode: "REG-CGH-001",
      address: "100 Health Avenue, Bengaluru",
      contactEmail: "contact@citygeneral.synthetic.ehr",
      contactPhone: "+91-80-4000-1000",
    },
  });

  const metroHospital = await prisma.hospital.upsert({
    where: { registrationCode: "REG-MHD-002" },
    update: {},
    create: {
      name: "Metro Heart & Diagnostics",
      registrationCode: "REG-MHD-002",
      address: "24 Care Plaza, Hyderabad",
      contactEmail: "contact@metroheart.synthetic.ehr",
      contactPhone: "+91-40-4000-2000",
    },
  });

  await prisma.user.upsert({
    where: { email: "admin@citygeneral.synthetic.ehr" },
    update: { activatedAt: new Date() },
    create: {
      fullName: "Dr. Kavita Kulkarni (Admin)",
      email: "admin@citygeneral.synthetic.ehr",
      passwordHash,
      role: UserRole.HOSPITAL_ADMIN,
      activatedAt: new Date(),
      hospitalAdminProfile: {
        create: { hospitalId: cityHospital.id },
      },
    },
  });

  await prisma.user.upsert({
    where: { email: "admin@metroheart.synthetic.ehr" },
    update: { activatedAt: new Date() },
    create: {
      fullName: "Suresh Iyer (Admin)",
      email: "admin@metroheart.synthetic.ehr",
      passwordHash,
      role: UserRole.HOSPITAL_ADMIN,
      activatedAt: new Date(),
      hospitalAdminProfile: {
        create: { hospitalId: metroHospital.id },
      },
    },
  });

  await prisma.user.upsert({
    where: { email: "dr.menon@citygeneral.synthetic.ehr" },
    update: { activatedAt: new Date() },
    create: {
      fullName: "Dr. Priya Menon",
      email: "dr.menon@citygeneral.synthetic.ehr",
      passwordHash,
      role: UserRole.DOCTOR,
      activatedAt: new Date(),
      doctorProfile: {
        create: {
          hospitalId: cityHospital.id,
          specialization: "Internal Medicine",
          licenseNumber: "MCI-SYNTH-1001",
          verificationStatus: DoctorVerificationStatus.VERIFIED,
          canUploadRecords: true,
        },
      },
    },
  });

  await prisma.user.upsert({
    where: { email: "dr.rao@metroheart.synthetic.ehr" },
    update: { activatedAt: new Date() },
    create: {
      fullName: "Dr. Vikram Rao",
      email: "dr.rao@metroheart.synthetic.ehr",
      passwordHash,
      role: UserRole.DOCTOR,
      activatedAt: new Date(),
      doctorProfile: {
        create: {
          hospitalId: metroHospital.id,
          specialization: "Cardiology",
          licenseNumber: "MCI-SYNTH-2002",
          verificationStatus: DoctorVerificationStatus.VERIFIED,
          canUploadRecords: true,
        },
      },
    },
  });

  console.log("Synthetic hospitals, admins, and doctors seeded successfully.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
