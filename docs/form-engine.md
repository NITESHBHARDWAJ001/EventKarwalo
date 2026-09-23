# Form engine & data collections

## Model

A **form definition** is JSON (`Form.definition`, frozen copy in `Form.publishedDefinition` on publish):

```
{ steps: [{ id, title, description? }],
  fields: [{ id, type, key, label, required, helpText?, placeholder?, options?, validation?, stepId?, visibleWhen? }],
  submitLabel?, successMessage? }
```

- 21 field types: text, textarea, number, email, phone, url, password, date, time, datetime, dropdown, multiselect,
  radio, checkbox, file, image, rating, address, signature, plus layout blocks `section` and `info`.
- Answers are stored under the field's `key`. Submissions record the form `version` they were made against.
- Custom regex validation is deliberately not supported (ReDoS risk); use type + min/max/length rules.

## Conditional logic

`visibleWhen = { combinator: 'all' | 'any', rules: [{ field: <key>, op, value? }] }`.
Operators: `eq neq in notIn contains gt gte lt lte filled empty`. One generic evaluator runs everywhere; nothing is
hand-coded per form. Visibility is resolved to a fixed point (a rule that depends on a hidden field sees it as unanswered).
Hidden questions are never asked, never required and never stored.

## Where the code lives (no shared package — two copies, backend is authoritative)

| | Backend | Frontend |
| --- | --- | --- |
| Definition schema (zod) | `backend/src/modules/forms/form-definition.ts` | `frontend/src/features/forms/engine/form-definition.ts` |
| Rules + validation | `backend/src/modules/forms/form-engine.ts` | `frontend/src/features/forms/engine/form-engine.ts` |

The frontend copy is only for rendering, instant feedback and conditional visibility. **Keep both in sync.**
The backend re-validates every submission (`createSubmission`) and returns `422 SUBMISSION_INVALID` with per-field errors.

## Submissions

Statuses: `DRAFT, SUBMITTED, UNDER_REVIEW, APPROVED, REJECTED, ARCHIVED`.
`APPROVED` / `REJECTED` additionally require `registration.approve` / `registration.reject`. Every change is audit-logged.
`createSubmission()` is the single entry point (staff entry today; the public registration endpoint will reuse it).
Exports are CSV with spreadsheet-formula injection protection.

## Collections

A collection is a configurable table: `Collection.fields` (same field model, no layout blocks) + `DataRecord.data` (JSONB).
Records are validated by the same engine. The API supports server-side search, sort (whitelisted to real field keys),
filters, pagination, bulk set/delete, CSV import (max 2,000 rows, invalid rows reported) and export.
"Status" is just a dropdown field — bulk status changes are a generic "set field to value" operation.

## Uploads

Files/images go browser → Cloudinary using a server-signed request (`POST /organizations/:orgId/uploads/sign`).
The API secret never leaves the server; folders are derived server-side; only Cloudinary URLs are accepted as answers.

## Module enforcement

Turning `forms_enabled` off for an event hides the tabs **and** makes the forms API return 403.

## Tests

```bash
cd backend
npm test          # engine unit tests (node:test)
npm run test:api  # API smoke test — needs the server running and the demo seed loaded
```
