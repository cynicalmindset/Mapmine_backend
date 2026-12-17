-- CreateTable
CREATE TABLE "UserCell" (
    "userId" TEXT NOT NULL,
    "h3Index" TEXT NOT NULL,
    "firstVisitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastVisitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "visitCount" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "UserCell_pkey" PRIMARY KEY ("userId","h3Index")
);

-- CreateIndex
CREATE INDEX "UserCell_h3Index_idx" ON "UserCell"("h3Index");

-- AddForeignKey
ALTER TABLE "UserCell" ADD CONSTRAINT "UserCell_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
