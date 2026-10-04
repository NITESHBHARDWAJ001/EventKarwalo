-- CreateEnum
CREATE TYPE "VendorStatus" AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED', 'BLOCKED');

-- CreateEnum
CREATE TYPE "PriceUnit" AS ENUM ('PER_EVENT', 'PER_HOUR', 'PER_DAY', 'PER_PERSON', 'PER_PLATE');

-- CreateTable
CREATE TABLE "ServiceCategory" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "icon" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServiceCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VendorProfile" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "businessName" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "tagline" TEXT,
    "about" TEXT,
    "logoUrl" TEXT,
    "coverUrl" TEXT,
    "city" TEXT,
    "state" TEXT,
    "basePinCode" TEXT,
    "yearsExperience" INTEGER,
    "teamSize" INTEGER,
    "languages" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "priceFrom" INTEGER,
    "priceTo" INTEGER,
    "priceUnit" "PriceUnit" NOT NULL DEFAULT 'PER_EVENT',
    "status" "VendorStatus" NOT NULL DEFAULT 'PENDING',
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "statusNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VendorProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VendorCategory" (
    "vendorId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,

    CONSTRAINT "VendorCategory_pkey" PRIMARY KEY ("vendorId","categoryId")
);

-- CreateTable
CREATE TABLE "VendorPortfolioItem" (
    "id" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "caption" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VendorPortfolioItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VendorPackage" (
    "id" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "price" INTEGER NOT NULL,
    "unit" "PriceUnit" NOT NULL DEFAULT 'PER_EVENT',
    "includes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VendorPackage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VendorServiceArea" (
    "id" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "pinCode" TEXT NOT NULL,

    CONSTRAINT "VendorServiceArea_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ServiceCategory_slug_key" ON "ServiceCategory"("slug");
CREATE UNIQUE INDEX "VendorProfile_ownerId_key" ON "VendorProfile"("ownerId");
CREATE UNIQUE INDEX "VendorProfile_slug_key" ON "VendorProfile"("slug");
CREATE INDEX "VendorProfile_status_idx" ON "VendorProfile"("status");
CREATE INDEX "VendorProfile_city_idx" ON "VendorProfile"("city");
CREATE INDEX "VendorCategory_categoryId_idx" ON "VendorCategory"("categoryId");
CREATE INDEX "VendorPortfolioItem_vendorId_sortOrder_idx" ON "VendorPortfolioItem"("vendorId", "sortOrder");
CREATE INDEX "VendorPackage_vendorId_sortOrder_idx" ON "VendorPackage"("vendorId", "sortOrder");
CREATE INDEX "VendorServiceArea_pinCode_idx" ON "VendorServiceArea"("pinCode");
CREATE UNIQUE INDEX "VendorServiceArea_vendorId_pinCode_key" ON "VendorServiceArea"("vendorId", "pinCode");

-- AddForeignKey
ALTER TABLE "VendorProfile" ADD CONSTRAINT "VendorProfile_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VendorCategory" ADD CONSTRAINT "VendorCategory_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "VendorProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VendorCategory" ADD CONSTRAINT "VendorCategory_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ServiceCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VendorPortfolioItem" ADD CONSTRAINT "VendorPortfolioItem_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "VendorProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VendorPackage" ADD CONSTRAINT "VendorPackage_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "VendorProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VendorServiceArea" ADD CONSTRAINT "VendorServiceArea_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "VendorProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Starting categories (the platform admin can add, rename, reorder or hide them).
INSERT INTO "ServiceCategory" ("id", "slug", "name", "icon", "sortOrder") VALUES
  ('cat_photography', 'photography', 'Photographers', 'camera', 10),
  ('cat_videography', 'videography', 'Videographers', 'video', 20),
  ('cat_catering', 'catering', 'Catering', 'utensils', 30),
  ('cat_dj', 'dj', 'DJ & Music', 'music', 40),
  ('cat_decor', 'decor', 'Decor & Floral', 'flower', 50),
  ('cat_venue', 'venue', 'Venues', 'building', 60),
  ('cat_makeup', 'makeup', 'Makeup & Styling', 'sparkles', 70),
  ('cat_anchor', 'anchor', 'Anchors & Emcees', 'mic', 80),
  ('cat_sound-light', 'sound-light', 'Sound, Light & Stage', 'speaker', 90),
  ('cat_tent', 'tent', 'Tents & Furniture', 'tent', 100),
  ('cat_security', 'security', 'Security & Crowd', 'shield', 110),
  ('cat_transport', 'transport', 'Transport', 'bus', 120),
  ('cat_printing', 'printing', 'Printing & Merchandise', 'printer', 130),
  ('cat_entertainment', 'entertainment', 'Live Entertainment', 'party', 140);
