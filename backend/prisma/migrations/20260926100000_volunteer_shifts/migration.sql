-- Volunteer shifts: time slots with a capacity that approved volunteers pick (or organizers assign).
CREATE TABLE "Shift" (
  "id"          TEXT NOT NULL,
  "orgId"       TEXT NOT NULL,
  "eventId"     TEXT NOT NULL,
  "title"       TEXT NOT NULL,
  "description" TEXT,
  "location"    TEXT,
  "startsAt"    TIMESTAMP(3) NOT NULL,
  "endsAt"      TIMESTAMP(3) NOT NULL,
  "capacity"    INTEGER NOT NULL DEFAULT 1,
  "createdById" TEXT,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"   TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Shift_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ShiftSignup" (
  "id"        TEXT NOT NULL,
  "shiftId"   TEXT NOT NULL,
  "userId"    TEXT NOT NULL,
  -- NULL = the volunteer picked it themselves; otherwise the organizer who assigned them.
  "addedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ShiftSignup_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Shift_eventId_startsAt_idx" ON "Shift"("eventId", "startsAt");
CREATE UNIQUE INDEX "ShiftSignup_shiftId_userId_key" ON "ShiftSignup"("shiftId", "userId");
CREATE INDEX "ShiftSignup_userId_idx" ON "ShiftSignup"("userId");

ALTER TABLE "Shift" ADD CONSTRAINT "Shift_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShiftSignup" ADD CONSTRAINT "ShiftSignup_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShiftSignup" ADD CONSTRAINT "ShiftSignup_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
