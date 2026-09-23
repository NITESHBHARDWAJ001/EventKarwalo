-- CreateEnum
CREATE TYPE "PassSubject" AS ENUM ('SUBMISSION', 'RECORD');

-- CreateEnum
CREATE TYPE "PassStatus" AS ENUM ('ACTIVE', 'REVOKED');

-- CreateEnum
CREATE TYPE "CheckInMethod" AS ENUM ('QR', 'MANUAL');

-- CreateTable
CREATE TABLE "QrPass" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "subjectType" "PassSubject" NOT NULL,
    "subjectId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "status" "PassStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "revokedById" TEXT,

    CONSTRAINT "QrPass_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attendance" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "passId" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'EVENT',
    "checkedInAt" TIMESTAMP(3) NOT NULL,
    "checkedInById" TEXT,
    "deviceId" TEXT,
    "operationId" TEXT NOT NULL,
    "method" "CheckInMethod" NOT NULL DEFAULT 'QR',
    "syncedLate" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Attendance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "QrPass_token_key" ON "QrPass"("token");

-- CreateIndex
CREATE INDEX "QrPass_eventId_status_idx" ON "QrPass"("eventId", "status");

-- CreateIndex
CREATE INDEX "QrPass_subjectType_subjectId_idx" ON "QrPass"("subjectType", "subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_operationId_key" ON "Attendance"("operationId");

-- CreateIndex
CREATE INDEX "Attendance_eventId_scope_checkedInAt_idx" ON "Attendance"("eventId", "scope", "checkedInAt");

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_passId_scope_key" ON "Attendance"("passId", "scope");

-- AddForeignKey
ALTER TABLE "QrPass" ADD CONSTRAINT "QrPass_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_passId_fkey" FOREIGN KEY ("passId") REFERENCES "QrPass"("id") ON DELETE CASCADE ON UPDATE CASCADE;
