-- AlterTable
ALTER TABLE "Form" ADD COLUMN     "publicCode" TEXT,
ADD COLUMN     "publicSettings" JSONB NOT NULL DEFAULT '{}';

-- CreateIndex
CREATE UNIQUE INDEX "Form_publicCode_key" ON "Form"("publicCode");
