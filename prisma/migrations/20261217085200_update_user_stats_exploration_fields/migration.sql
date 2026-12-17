-- Rename user_stats exploration columns without dropping existing data
ALTER TABLE "user_stats" RENAME COLUMN "area" TO "areaUnlockedM2";
ALTER TABLE "user_stats" RENAME COLUMN "cells" TO "totalCells";
ALTER TABLE "user_stats" ALTER COLUMN "totalCells" SET DEFAULT 0;
ALTER TABLE "user_stats" ALTER COLUMN "totalCells" TYPE INTEGER USING ROUND("totalCells")::INTEGER;
