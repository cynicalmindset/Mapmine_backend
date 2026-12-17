-- AlterTable
ALTER TABLE "Activity" ADD COLUMN     "boundary" JSONB,
ADD COLUMN     "enclosedAreaM2" DOUBLE PRECISION NOT NULL DEFAULT 0;
