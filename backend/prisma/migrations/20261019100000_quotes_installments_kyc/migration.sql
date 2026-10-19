-- Quotation details, advance / balance / phase payments, and vendor KYC.

-- New states and enums
ALTER TYPE "BookingStatus" ADD VALUE IF NOT EXISTS 'CONFIRMED';
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'PARTIALLY_REFUNDED';
CREATE TYPE "InstallmentStatus" AS ENUM ('PENDING', 'PAID', 'CANCELLED', 'REFUNDED');
CREATE TYPE "KycStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'CHANGES_REQUESTED');
CREATE TYPE "KycEntity" AS ENUM ('INDIVIDUAL', 'PROPRIETORSHIP', 'PARTNERSHIP', 'COMPANY');
CREATE TYPE "KycDocKind" AS ENUM ('PAN_CARD', 'ADDRESS_PROOF', 'BUSINESS_PROOF', 'GST_CERTIFICATE', 'BANK_PROOF');

-- Quotation details travel with the bid, every revision of it, and the booking it becomes (items, inclusions, terms, payment schedule).
ALTER TABLE "Bid" ADD COLUMN "details" JSONB;
ALTER TABLE "BidRevision" ADD COLUMN "details" JSONB;
ALTER TABLE "Booking" ADD COLUMN "details" JSONB;

-- Phase-wise payments
CREATE TABLE "BookingInstallment" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "percent" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "daysBeforeEvent" INTEGER,
    "dueAt" TIMESTAMP(3),
    "status" "InstallmentStatus" NOT NULL DEFAULT 'PENDING',
    "paidAt" TIMESTAMP(3),
    "reminderSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookingInstallment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "BookingInstallment_bookingId_seq_key" ON "BookingInstallment"("bookingId", "seq");
CREATE INDEX "BookingInstallment_status_dueAt_idx" ON "BookingInstallment"("status", "dueAt");
ALTER TABLE "BookingInstallment" ADD CONSTRAINT "BookingInstallment_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Payment" ADD COLUMN "installmentId" TEXT;
ALTER TABLE "Payment" ADD COLUMN "refundedAmount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Payment" ADD COLUMN "gatewayOrderId" TEXT;
CREATE INDEX "Payment_gatewayOrderId_idx" ON "Payment"("gatewayOrderId");
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_installmentId_fkey" FOREIGN KEY ("installmentId") REFERENCES "BookingInstallment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Vendor KYC: details are encrypted where sensitive; documents are kept encrypted in the database, never at a public address.
CREATE TABLE "VendorKyc" (
    "id" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "status" "KycStatus" NOT NULL DEFAULT 'DRAFT',
    "entityType" "KycEntity",
    "legalName" TEXT,
    "panEnc" TEXT,
    "panHint" TEXT,
    "gstin" TEXT,
    "addressLine" TEXT,
    "city" TEXT,
    "state" TEXT,
    "pinCode" TEXT,
    "contactName" TEXT,
    "contactPhone" TEXT,
    "contactEmail" TEXT,
    "submittedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VendorKyc_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "VendorKyc_vendorId_key" ON "VendorKyc"("vendorId");
CREATE INDEX "VendorKyc_status_idx" ON "VendorKyc"("status");
ALTER TABLE "VendorKyc" ADD CONSTRAINT "VendorKyc_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "VendorProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "VendorKycDocument" (
    "id" TEXT NOT NULL,
    "kycId" TEXT NOT NULL,
    "kind" "KycDocKind" NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VendorKycDocument_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "VendorKycDocument_kycId_idx" ON "VendorKycDocument"("kycId");
ALTER TABLE "VendorKycDocument" ADD CONSTRAINT "VendorKycDocument_kycId_fkey" FOREIGN KEY ("kycId") REFERENCES "VendorKyc"("id") ON DELETE CASCADE ON UPDATE CASCADE;
