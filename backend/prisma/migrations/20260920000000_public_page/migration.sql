-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "publicConfig" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "FormSubmission" ADD COLUMN     "publicRef" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "FormSubmission_publicRef_key" ON "FormSubmission"("publicRef");
