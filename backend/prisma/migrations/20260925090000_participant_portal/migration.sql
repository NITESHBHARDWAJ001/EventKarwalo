-- Participant portal: link a registration to a person's account by the email on the registration,
-- and record what the person is at the event (attendee, volunteer, performer, ...).
CREATE TYPE "ParticipantType" AS ENUM ('ATTENDEE', 'VOLUNTEER', 'PERFORMER', 'SPEAKER', 'JUDGE');

ALTER TABLE "FormSubmission"
  ADD COLUMN "emailNormalized" TEXT,
  ADD COLUMN "participantType" "ParticipantType" NOT NULL DEFAULT 'ATTENDEE';

CREATE INDEX "FormSubmission_emailNormalized_idx" ON "FormSubmission"("emailNormalized");

-- Backfill from each form's first email question (same rule the app uses when a registration is created).
UPDATE "FormSubmission" s
SET "emailNormalized" = NULLIF(lower(btrim(s.data ->> k.key)), '')
FROM (
  SELECT f.id AS form_id,
         (SELECT e ->> 'key' FROM jsonb_array_elements(f."publishedDefinition" -> 'fields') e WHERE e ->> 'type' = 'email' LIMIT 1) AS key
  FROM "Form" f
  WHERE f."publishedDefinition" IS NOT NULL
) k
WHERE s."formId" = k.form_id AND k.key IS NOT NULL AND s."emailNormalized" IS NULL;
