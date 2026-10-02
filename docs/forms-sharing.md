# Shareable forms, calculated fields, save-and-resume, per-form colours

## Sharing a form with a link

A **General** form can be opened to anyone at `/f/:code` (no account). Registration and feedback forms keep being shared
from the event page (they have their own rules: capacity, dedup, status lookup), so `PUT .../forms/:id/sharing` refuses them.

- The code is 10 random characters (`Form.publicCode`, unique), created the first time the link is switched on and **never
  changed** afterwards: a link people already have keeps working, and a switched-off link stays dead.
- Settings live in `Form.publicSettings` (JSON, `form-sharing.ts`): `enabled`, `closesAt`, `limit`, `uniqueEmail`,
  `allowDrafts`, `note`, `theme`. Changing them never needs a republish; the *questions* are still versioned by publishing.
- A form is reachable only if: link on **and** form published **and** purpose GENERAL **and** event public
  (published/live/completed) **and** organization active **and** the event's `forms_enabled` module on. Otherwise it is a 404,
  indistinguishable from a wrong code.
- Public endpoints (`/api/v1/public/forms/:code` …) return a whitelisted payload: definition, name, description, theme, note,
  availability. No ids, no settings. Submitting is rate-limited, has a honeypot, and re-validates everything server-side.
- Open forms are listed on the event page in a **Forms** section (toggle in the Public page editor); `GET /public/events/:slug`
  returns `forms: [{ name, description, code }]` only.
- Uploads: `POST /public/forms/:code/uploads/sign` issues a signed Cloudinary upload only while the form is open and has a
  file/image question.

## Per-form colours

`publicSettings.theme` accepts only `primary`, `secondary`, `accent`, `fontHeading`, `fontBody`, `radius`, `mode` (same
controlled tokens as the rest of the app). It is layered over the event's resolved theme; anything unset inherits. No images
and no CSS are accepted, so a shared form can't be turned into anything else.

## Calculated fields

Field type `calculated` with a `formula`, optional `decimals`, `prefix`, `suffix`. Choice options can carry an `amount`
(e.g. a ticket price) which is what a choice is *worth* inside a formula (multi-select: the sum).

```
{people} * {meal}          round({total} * 1.18, 2)          if({age} >= 18, 500, 250)
```

Operators `+ - * / %`, comparisons and `&& ||`, and `round floor ceil abs min max sum if`. It is a hand-written parser
(`formula.ts`), never `eval`; length and nesting are capped. Formulas are validated when the form is saved (known questions
only, no self-reference, **no circular references**). The browser shows a live total as people type, but the **server
recomputes every calculated field on submit and ignores whatever the client sent**. Hidden questions count as 0. Division
by zero gives an empty result. The two copies of the engine (`backend/.../forms/formula.ts` and
`frontend/.../forms/engine/formula.ts`) are kept in sync by hand, as with the rest of the form engine.

## Save and resume

"Save and finish later" stores a `DRAFT` submission and hands back a code (`XXXX-XXXX-XXXX`) and a link
(`/f/:code?resume=…`). The code is the secret: 60 bits, only valid for that form, expires after 30 days of inactivity.

- Drafts keep only real answerable questions: **passwords are never stored**, calculated values are dropped, size is capped.
- Drafts are **not responses**: excluded from the responses list, response counts, CSV export and analytics.
- Finishing turns the same row into the submitted response (same reference), after full validation, the open/limit checks
  and the unique-email check.

## Not built (deliberately)

Payment fields (needs a provider account and webhooks, planned), sharing for Registration/Feedback purposes, and per-question
pricing beyond `amount`.
