-- Per-event participant portal settings: which cards each kind of person sees, and a welcome note per kind.
ALTER TABLE "Event" ADD COLUMN "portalSettings" JSONB NOT NULL DEFAULT '{}';
