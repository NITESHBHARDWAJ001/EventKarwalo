# Certificates, feedback, analytics & event cloning

## Certificates

| Table | Purpose |
| --- | --- |
| `CertificateTemplate` | A background image (`backgroundUrl`, Cloudinary-only) plus positioned `fields` (JSON, zod-validated on read and write). |
| `Certificate` | One row per `(templateId, subjectType, subjectId)` — the unique constraint makes issuing idempotent, so re-issuing to the same person returns the existing row instead of duplicating it. `verifyCode` is a `makePublicRef()` code, the same generator used for registration references and QR tokens. |

Like `QrPass`, a certificate references its recipient loosely (`subjectType: SUBMISSION \| RECORD`, `subjectId`, no FK)
— deliberate, matching the rest of the app, but it means there's no DB cascade if the submission or record is later
deleted; test scripts that delete submissions clean up their certificates explicitly, the same pattern already used
for QR passes.

### Rendering — deliberately client-side

There is no server-side canvas or PDF library. The browser composites the certificate:

```
frontend/src/features/certificates/certificate-render.ts   canvas compositing + Cloudinary upload
frontend/src/features/certificates/TemplateEditorPage.tsx  drag-to-position field editor, live WYSIWYG preview
frontend/src/features/certificates/CertificatesPage.tsx    template list, issue flow, issued-certificates list
```

`renderCertificate()` draws the background at its native resolution, then each field at `(x%, y%)` with `fontSize`
scaled from a fixed 1000px reference width — so positions and sizes authored in the (responsive) editor preview
render identically regardless of the actual background image's resolution. Fonts are the same five Google Fonts
already loaded for event theming (`fraunces`, `inter`, `sora`, `plex-serif`, `dm-sans`), so no extra font loading is
needed in canvas.

Issuing one certificate is three calls in sequence: `POST /certificates` (creates the row, idempotent) → render to a
canvas → upload the PNG through the existing signed-upload flow (`staffUploader`, same one used for cover images and
sponsor logos) → `PUT /certificates/:id/image` attaches the URL. Bulk-issuing from the "Issue certificates" dialog
just repeats this per selected recipient, sequentially, with per-person error handling — a failure on one person
doesn't stop the rest, and each result is reported individually.

### Verification

`GET /public/certificates/:code` is intentionally coarse: `{ valid: true, recipientName, eventName, templateName,
imageUrl, issuedAt }` or `{ valid: false }`. It does not distinguish "code doesn't exist" from "revoked" — same
principle as registration lookups not leaking existence. `/verify/:code` is a standalone, event-agnostic public page
(no theming, no event context) so a certificate stays verifiable independent of the issuing event's own page.

An approved registrant also sees their own certificate (image, download button, verify link) on their existing
registration-status page once one has been issued to their submission, via the same `certificate: {verifyCode,
imageUrl}` field added to `GET /public/registrations/:ref`.

## Feedback

Feedback is a form with `purpose: FEEDBACK`, submitted publicly through its own section (`FeedbackSection.tsx`,
structurally a simplified copy of `RegistrationSection.tsx` — no reference code, no capacity/closing-date logic,
just a thank-you state) and its own endpoint, `POST /public/events/:slug/feedback`. It reuses the honeypot check but
has no dedup: unlike registration, submitting feedback twice is allowed.

The public page's Sections card and a dedicated Feedback card (form picker + note, mirroring Registration's) live in
`PublicPageEditor.tsx`. `effectiveSections()` shows the section only when a published `FEEDBACK` form exists **and**
the organizer hasn't explicitly switched it off — same rule as Registration.

## Analytics

`GET /organizations/:orgId/events/:eventId/analytics` (`analytics.service.ts`) aggregates registrations (status
breakdown + day-by-day trend), attendance by session, task completion, and per-question averages/distributions for
every published `FEEDBACK` form. It is **not gated by any module flag** — organizers can always see analytics for
whatever is actually on, and a module being off just means that section of the dashboard is empty.

One correctness detail worth calling out because it was easy to get wrong: `registrationStats()`'s status
breakdown must filter `form: { purpose: 'REGISTRATION' }` explicitly, or feedback submissions get counted as
registrations in the total. `api-smoke-phase8.mjs` asserts the exact seeded count for this reason.

The frontend (`features/analytics/`) follows the dataviz skill's rules throughout: status colors (approved/pending/
rejected) are the reserved status scale, never reused for generic series identity; session attendance and feedback
distributions use a single brand hue since they're pure magnitude, not categorical identity; bars have rounded
data-end squares anchored to the baseline.

## Event cloning

`POST /organizations/:orgId/events/:eventId/clone` (`clone.service.ts`) creates a new `DRAFT` event
(`clonedFromId` set) inside one transaction. Copied: sub-event hierarchy (times cleared), forms (as drafts, no
published version, no submissions), collections (field definitions only, no records), tasks (reset to `TODO`, no
assignees — assignees are people-specific to the old event), the theme override, feature-flag overrides, and the
public page config (sponsors/FAQs/venue carry over since they're reusable; `registration.formId` and
`feedback.formId` are explicitly nulled since the old form ids don't exist in the new event).

Deliberately **not** copied: registrations, attendance, QR passes, certificates, announcements, audit log — anything
that represents what happened at a specific past event rather than how the event is organized.

Only `org_admin` (via `event.create`, an org-wide, unnarrowed permission) can clone. The frontend entry point is a
"Clone event" section on Settings (`EventSettingsPage.tsx`) — a small dialog for the new name and optional new
dates, navigating to the new event's Overview on success.

## Not built yet

- Bulk-issue does not send the recipient a notification (email/SMS) that a certificate is ready — they find out by
  checking their registration-status page, same as with QR passes.
- No PDF export for certificates, only PNG (kept consistent with the "no server-side rendering library" decision).
