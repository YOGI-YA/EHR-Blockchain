-- AlterTable
ALTER TABLE "MedicalRecord" ADD COLUMN     "ipfsCid" TEXT,
ADD COLUMN     "storageProvider" TEXT NOT NULL DEFAULT 'LOCAL';
