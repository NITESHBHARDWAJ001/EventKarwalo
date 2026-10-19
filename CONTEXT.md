# Event Karwalo: project context for Claude

> **How to use this file:** it is a hand-off. If you are a fresh Claude session (for example on another account), read it fully
> before doing anything. It records what the product is, how it is built, the rules the owner set, what is done, what is
> pending, and the traps already hit. Keep it updated at the end of each piece of work. Last updated: 2026-09-25.
> No secrets are stored here (API keys, DB URLs and Cloudinary keys live in each app's untracked `.env`).

---

## 1. What this is

**Event Karwalo** ("Plan. Organize. Manage. Done.") is a configurable **Event Operating System**: colleges, clubs, NGOs and
companies run events end to end (registration, forms, QR check-in, schedule, tasks, certificates, feedback, analytics, public
pages). The owner is Nitesh Bhardwaj (git user), building it solo with Claude, on Windows 11, repo at `E:\EventKarwalo`.

### Hard architecture rules (from the owner, do not break)
- **Two independent apps. NOT a monorepo. No shared code.** `frontend/` and `backend/` each deploy on their own.
  Cross-cutting logic that both sides need (form engine, formula parser, theme tokens, section keys) is **duplicated on each
  side and kept in sync by hand**. The backend is authoritative; the frontend copy is only for UX.
- **Express, not NestJS.** Prisma 6 + PostgreSQL. Cloudinary for uploads.
- Frontend: React 19, Vite, TypeScript, Tailwind v4, shadcn/ui (base-ui `render={...} nativeButton={false}` pattern),
  React Router, TanStack Query, Zustand, React Hook Form, Zod, dnd-kit, Dexie (offline).
- **Never store arbitrary CSS/HTML.** Theming is controlled tokens only.
- Every mutation calls `audit()`. Feature flags gate modules per org/event.

---

## 2. Owner preferences and working rules

- Delivered in **phases with thorough testing**: unit tests + API smoke tests against the real dev DB + browser verification.
  Say plainly when something fails; do not claim "done" without running it.
- **Email and notifications are deliberately out of scope** (owner said skip). Payments are "later".
- The owner writes in casual, typo-heavy English; answer in clear plain English, short, no jargon walls.
- Wants **mobile and desktop both good**; the Android app is a real deliverable (Capacitor, built without Android Studio).
- Everything Android-related was installed on the **E: drive only** (space).
- Confirm before hard-to-reverse or outward-facing actions. Never use the live DB as a Prisma shadow DB (see traps).
- Commit only when asked. Git commits end with the attribution line the harness specifies.

---

## 3. Repo layout

```
E:\EventKarwalo
  backend/    Express + Prisma API (src/modules/*, prisma/, test/)
  frontend/   React app + Capacitor (src/features/*, src/pages/*, android/)
  docs/       setup, rbac, form-engine, public-page, qr-attendance, certificates, android, forms-sharing
  CONTEXT.md  this file
  README.md   status + how to run tests
  EventKarwalo-debug.apk   latest debug APK (gitignored)
```

Key backend modules (`backend/src/modules/`): `auth`, `organizations`, `rbac`, `permissions`, `platform`, `events`,
`forms` (definition, engine, formula, sharing), `submissions`, `public-events` (public page, public forms, directory),
`attendance`/`qr`, `certificates`, `analytics`, `themes`, `feature-flags`, `audit`.

Key frontend areas (`frontend/src/`): `features/{forms,public-event,public-page,public-form,marketing,landing,theme,...}`,
`pages/` (Dashboard, Members, Roles, OrgSettings, Activity, Account, PlatformAdmin, SelectOrg), `layouts/{OrgLayout,MobileTabBar}`,
`routes/router.tsx`, `theme/`, `stores/`, `api/client.ts`, `native.ts`.

---

## 4. Domain model and rules

### RBAC
- **User is not Role.** `UserRoleAssignment` = (user, role, org?, event?, subEvent?). A user can hold many roles.
- Permission scopes: `GLOBAL / ORGANIZATION / EVENT / SUB_EVENT / ASSIGNED_ONLY`. Route guard: `requirePermission()`.
- Org routes return **404, not 403**, across tenants. A `PLATFORM_ONLY` permission list exists.
- Super admin creates permissions and system roles (Platform admin). Org admins create custom org roles and give members
  multiple roles. `rolesVisibleToOrg()` uses `OR:[{key:null},{key:{not:'super_admin'}}]` (SQL NULL trap, see traps).
- Seeded system roles: super_admin, org_admin, event_manager, volunteer, judge, participant, etc. 61 permissions.

### Feature flags
Per module (`forms_enabled`, `public_page_enabled`, ...), resolved platform → org → event.

### Themes
`ThemeConfig` table (`level`, `ownerId`). Tokens: primary/secondary/accent (hex), fontHeading
(`fraunces|inter|sora|plex-serif`), fontBody (`inter|plex-sans|dm-sans`), radius (`sharp|soft|round`), density, mode
(`light|dark|system`), logo/favicon/cover (https). Resolved **Platform → Org → Event**. Frontend: `theme-engine.ts`
(`themeStyle`, `applyTheme`, `resolveMode`). The admin app already has dark tokens (`.dark` in `index.css`).

### Public event page (`Event.publicConfig` JSON, validated by `public-config.ts`)
- Sections (`SECTION_KEYS`): about, announcements, schedule, subEvents, speakers, venue, registration, forms, feedback,
  sponsors, faqs, contact. `effectiveSections()` = enabled AND has content.
- New in Step 2: `layout` (`top|sidebar`), `order` (unique section keys; `resolveOrder()` appends missing ones in default order),
  `hero.style` (`banner|centered`). Old pages with none of these render exactly as before.
- Frontend renderer builds a `blocks` record and renders in order with alternating tone; sidebar layout has scroll-spy and a
  mobile slide-down menu. Presets and templates live in `frontend/src/features/public-page/presets.ts`
  (16 theme presets, 5 templates: Conference, Hackathon, College fest, Workshop, Meetup). Templates are client-side one-shot
  fills; nothing saves until Save.

### Forms
- Form engine duplicated backend/frontend. Field types incl. `calculated`. Versioned by publishing.
- **Shareable forms:** `Form.publicCode` (10 chars, created once, never changes) + `Form.publicSettings` JSON
  (`enabled, closesAt, limit, uniqueEmail, allowDrafts, note, theme`). Public link `/f/:code`, **GENERAL purpose only**
  (registration/feedback are shared through the event page). 404 unless link on + published + GENERAL + event public + org active + `forms_enabled`.
- **Calculated fields:** hand-written safe parser (`formula.ts`, no eval; length 300, nesting 20; functions
  round/floor/ceil/abs/min/max/sum/if; comparisons, `&& ||`); option `amount`; cycle detection at save; **server recomputes on submit**.
- **Save & resume:** `FormSubmission.status=DRAFT`, resume code = publicRef (`XXXX-XXXX-XXXX`), 30-day TTL, passwords never stored,
  drafts excluded from lists/counts/CSV/analytics.
- Per-form colours limited to primary/secondary/accent/fonts/radius/mode.

### Participant portal (added 2026-09-25)
- Owner decisions: attendees may be volunteers/performers etc.; two modes: **guest by reference code** (read-only) and **account
  login**. Accounts are linked to registrations **by email only, without verification for now** (owner accepted the risk; verify
  when email sending exists). Ticket types/capacity and payments are set aside.
- `FormSubmission.emailNormalized` + `participantType` (enum ATTENDEE/VOLUNTEER/PERFORMER/SPEAKER/JUDGE); migration
  `20260925090000_participant_portal` (with backfill). Backend `modules/portal/*` (`linkedEmail()` is the one place to require
  verified email later), routes `/me/*`, `/public/registrations/:ref/portal`, and `PATCH .../participant-type`.
  Frontend `features/portal/*`, routes `/me`, `/me/events/:slug`, guest route reuses `/e/:slug/registration/:ref`.
- Phase 2 (2026-09-26): application forms (`definition.participantType`), portal **To do** cards driven by shared forms
  (`publicSettings.portalFor`), 11 form templates (`builder/form-templates.ts`; note 3 basic ones already existed before), event
  starters with "Set it up for me" (`events/setup.ts`).
- Phase 3 (2026-09-26): volunteer shifts (`modules/shifts`, `features/shifts`, migration `20260926100000_volunteer_shifts`); reuse task
  permissions + `tasks_enabled`; volunteers self-serve from the portal; rules in `signUp()`.
- Phase 4 (2026-09-26): per-type portal settings (`modules/portal/portal-settings.ts`, `Event.portalSettings`, event **Portal** tab,
  server strips hidden cards' data, welcome notes) and a participant-type filter/column on Responses. Migration `20260926140000_portal_settings`.
- Phase 5 (2026-09-27): **teams and judging** (`modules/teams`, `modules/judging`, `features/judging`, migration `20260927090000_teams_judging`,
  permission `judging.manage`, docs `docs/teams-judging.md`). Judges score via `/me/judging` (assigned-judge check, not a permission).
  Scoring maths in `judging-math.ts` (unit-tested). Team/Results portal cards; `portalSettings.teams` switches participant-made teams on.
- Next: clone shifts/portal settings/teams with an event, shift/check-in link, team project details, public leaderboard, winners' certificates,
  email verification (needs email).

### Vendor marketplace (added 2026-10-02, phase 1)
- A vendor is a `VendorProfile` owned by a user (NOT an organization). Whole module is behind platform flag `marketplace_enabled` (default off;
  super admin toggles it in the **Marketplace** admin page). New profiles are PENDING until approved. No contact details are stored or allowed:
  `modules/vendors/contact-guard.ts` rejects phones/emails/links/handles in all profile text (reuse it for chat). Service areas are 6-digit pin codes
  or 3-digit prefixes. Migration `20261002100000_vendors`, docs `docs/vendors.md`, demo seed `npm run prisma:seed:vendors`, smoke test `api-smoke-vendors.mjs`.
- Owner decisions still open: payment provider (Razorpay Route suggested).
- Phase 2 (2026-10-03): chat (`modules/chat`, `features/chat`, migration `20261003100000_chat`, polling, contact guard refuses contact/payment details and logs `ContactFlag`).
- Phase 3 (2026-10-04): requirements + bidding (`modules/requirements`, `features/requests`, `dashboard/LeadPages`, migration `20261004100000_requirements_bids`). Defaults chosen by Claude, change if the owner disagrees: anyone signed in can post; vendors see only bid count + price range; poster has a 3-day grace after the deadline, then EXPIRED + strike if bids were ignored; 3 strikes/90 days pause posting 14 days.
- Phase 4 (2026-10-05): bookings + money (`modules/bookings`, `features/bookings`, `admin/MoneyAdmin`, migration `20261005100000_bookings`). **No real gateway yet**: the `test` payment provider only (PAYMENT_PROVIDER, off in production); real Razorpay/Stripe is still the owner's decision. Commission default 10% frozen per booking; escrow-style hold, payouts recorded by admin by hand; strikes + auto-suspend for vendor cancellations.
- Phase 5 (2026-10-06): reviews (`modules/reviews`, `features/reviews`, migration `20261006100000_reviews`): completed-booking-only, one per booking, vendor reply once, admin hide/restore, cached rating on the vendor.
- Phase 6 (2026-10-07): notifications (`modules/notifications`, `features/notifications`, migration `20261007100000_notifications`): in-app inbox + bell, email behind a provider interface (log in dev, resend written but untried, none in production), per-user email opt-out, throttled chat messages, "bidding closed" reminder. Earlier note that email was out of scope is superseded for the marketplace.
- Phase 7 (2026-10-08): admin analytics (`modules/marketplace/analytics.service.ts`, `admin/AnalyticsAdmin.tsx`): KPIs, request-to-paid funnel, daily trends, supply/demand by service, uncovered pin-code areas, top vendors, leak watchlist. The Marketplace admin page is now tabbed.
- Public page builder (2026-10-09): the event page is now an ordered list of blocks with per-block designs and looks, 5 content block types, 4 hero designs, 5 block-based templates and a full-screen visual editor (`features/public-page/editor/*`, canvas = iframe at `/builder-frame`). Config in `Event.publicConfig.blocks` (no migration; old pages derive blocks server-side). See `docs/public-page.md`.
- Phase 8 (2026-10-18): vendor/bidding flow completion, see `docs/vendors.md` "Vendor flow completion": earnings + encrypted payout details (`PAYOUT_ENCRYPTION_KEY`), availability calendar (busy = blocked day or paid job, IST days), own/admin page preview, package requests, request edit/extend + coverage hint, saved vendors, reports queue, admin requests tab, booking detail + receipt, how-it-works page. Migration `20261018100000_marketplace_extras`; smoke test `api-smoke-extras.mjs`.
- Phase 10 (2026-10-19): itemised quotations + vendor-proposed payment plans + phased payments (advance, balance, milestones) + tiered refunds + vendor KYC + Razorpay provider. See `docs/vendors.md` "phase 10" and `ARCHITECTURE.md` sections 11 and 12, and `docs/payments.md`. Migrations `20261019100000_quotes_installments_kyc`, `20261019110000_payment_pending`. Admin rules live in PlatformSetting `marketplace_rules` (`modules/marketplace/marketplace-rules.ts`). Decisions made with the owner: vendor proposes the plan within admin limits (default 30/70, at most 4 payments, admin minimum first payment); refund tiers by days before the event (default 14+ 100%, 7 to 13 50%, under 7 0%, vendor cancel always 100%); KYC required before sending any quote and before payouts; gateway fee absorbed in the commission. Traps: the server always recomputes totals; compare JSON with `stable()` (Postgres reorders keys); webhooks are mounted before the JSON parser (signature covers raw bytes); older smoke suites must run under `test/_rules.mjs` legacy rules; the Razorpay provider has only been tested with a stubbed gateway; if `api-smoke-shifts.mjs` is interrupted it can leave `shift.*@example.test` registrations behind, which break the fixed counts in `api-smoke-phase8.mjs`; the public rate limiter can also trip when the whole chain runs back to back (restart the backend to reset it).
- Platform admin home (2026-10-18): `/o/:org/platform` is now a control room: Overview (attention queues that link into the marketplace, platform numbers, sign-ups chart), Organizations (deactivate hides public pages only), People (deactivate blocks sign-in and ends sessions; not yourself), Switches (all 14 platform feature flags with plain-language hints; audited as `platform.flag_changed`), Activity (platform-wide audit log), plus the old Permissions / System roles / Appearance. Backend `modules/platform/platform-admin.service.ts`, routes under `/platform/*`; org dashboard shows a "Platform needs you" strip for super admins. Test `api-smoke-platform.mjs` (59).
- Customer dashboard + demo marketplace data (2026-10-18): `/home` customer overview with a to-do list, new `CustomerLayout` around requests / bookings / messages / saved, quote cards with ratings, messages search + unread filter, smoothed top-rated sort. `npm run prisma:seed:marketplace` builds realistic activity through the real API (logins in `docs/vendors.md`); `api-smoke-demo.mjs` checks it.
- UI refresh (2026-10-19): public pages on a dark "stage" palette around the unchanged orange brand, hand-made SVG art (`components/art/Art.tsx`), registration that asks what the person wants to do first (organize / hire / offer / just register for an event: no account), one `AppTopBar` with the bell and account menu in every dashboard (never the sidebar), shared dashboard blocks, a scripted route QA sweep. See `docs/ui-design-and-qa.md`.
- `ARCHITECTURE.md` (repo root) is the single overview of the whole system: layout, request path, data, RBAC, config layers, marketplace, quotations, payments and payouts, frontend, look and feel, offline, security, jobs, testing, deployment, limits, how to extend. Keep it updated when a section changes.
- Next phases:, admin analytics, notifications.

### Other shipped features
QR passes + event-day check-in + offline scanning/sync (Dexie), live dashboard, tasks/schedule/announcements, certificates
(client-rendered, publicly verifiable at `/verify/:code`), feedback, analytics, event cloning, sign-up → create org →
org settings → audit-log UI → account page, public marketing site (`/`, `/features`, `/how-it-works`, `/events`,
`/organizations`, `/about`, `/faq`, `/privacy`, `/terms`), public organization directory + event listings, bottom tab bar on
phones/app.

---

## 5. Status of the roadmap

| Item | Status |
| --- | --- |
| Phases 1 to 8 (foundation → certificates/analytics/clone) | Done |
| RBAC console (permission sets, system roles, custom org roles, multi-role) | Done |
| Marketing site, directory, sign-up/org/settings/audit/account | Done |
| Capacitor Android app | Done (APK builds) |
| Step 1: shareable forms, calculated fields, save-and-resume, per-form colours | Done |
| Step 2: event page builder (sections order, templates, 16 themes, sidebar layout, hero style) | Done |
| Step 3: dashboard theming (super admin platform theme, org admin org theme) | Done (2026-09-24/25) |
| Participant portal, phase 1 (guest by ref + account by unverified email; attendee/volunteer cards; organizer sets participant type) | Done (2026-09-25), see `docs/participant-portal.md` |
| **Payments** (Razorpay vs Stripe, keys, webhook, "pending payment" registration state) | **Not started, owner said later.** Needs owner decisions: provider, test keys, payment as its own field or part of registration |

Known gaps: standalone public link only for GENERAL forms; responses table shows only the first few columns (calculated total
has no own column); teams/judging, workflow engine, PDF certificates, CSV import, bulk approve, waitlist/session capacity,
sponsors management page, speaker/judge self-service, email/notifications (skipped on purpose), drag-and-drop section
reordering (arrow buttons only), event-level theme UI already exists in the Public page editor.

Step 3 details: `GET/PUT/DELETE /platform/theme` (`platform.manage`) and `/organizations/:orgId/theme`
(`organization.update`), helpers in `themes.service.ts` (`readThemeOverride`, `saveThemeOverride`, `resetThemeOverride`;
platform row has NULL ownerId so it is looked up with `findFirst`, not the compound unique). UI: shared
`frontend/src/features/theme/ThemeEditor.tsx` used in Platform admin → Appearance tab and Organization settings → Appearance.

---

## 6. How to run everything locally

Dev servers are configured in `.claude/launch.json` (`backend` :4000, `frontend` :5174); in the Claude desktop app use
`preview_start` with those names. Manually:

```bash
cd backend && npm run dev        # API on :4000
cd frontend && npm run dev       # web on :5174
```

Demo logins (seed data, password for all: `EventKarwalo@123`):
`superadmin@eventkarwalo.dev` (platform), `admin@siet.edu` (org admin, org slug `siet`), `manager@siet.edu`,
`volunteer@siet.edu`, `judge@siet.edu` (+ a participant). Demo event slug: `siet-tech-fest-2026`.

Tests:
```bash
cd backend && npm test          # 34 unit tests
cd backend && npm run test:api  # 11 API smoke suites (server must be running, demo seed loaded)
cd frontend && npm test         # 15 unit tests;  npx tsc --noEmit for types (there is no ESLint config)
```
Last known results: backend unit 44, frontend 15; API suites api-smoke 34, ops 60, public 65, checkin 66, phase8 65,
rbac 48, account 58, forms 45, portal 62, shifts 45, judging 96, extras 104; all passing. **Run API suites with short pauses between them or singly**: back-to-back runs
can trip the public rate limiter (RATE_LIMITED failures in phase8's certificate verification are that, not a bug).
Tests clean up after themselves. Demo DB baseline: 1 event, 1 org, 7 users, 61 permissions, 3 certificates,
20 registration + 6 feedback submissions, 2 forms.

Database changes: hand-write migration SQL then `npx prisma migrate deploy` (see traps), then stop the backend before
`prisma generate`.

---

## 7. Deployment

- **Backend on Render**, root dir `./backend`.
  Build: `npm install --include=dev && npx prisma generate && npm run build && npm run deploy:db`
  Start: `npm start`.
  `deploy:db` = `prisma migrate deploy && tsx prisma/seed-core.ts` (seed-core creates permissions, system roles, platform
  theme, flags only, **no demo users**). Live URL: `https://eventkarwalo.onrender.com` (API base `/api/v1`).
  Render env `CORS_ORIGIN` must include the Vercel URL and `http://localhost` / `https://localhost` (Capacitor app).
- **Frontend on Vercel:** `frontend/vercel.json` (SPA rewrite to `/index.html`, `/sw.js` no-cache, `/assets` immutable).
  Optional `VITE_PUBLIC_URL` so links shared from the app use the web domain.
- **Before pushing:** commit the migration folders `backend/prisma/migrations/20260923173617_org_profile`,
  `20260924080000_form_public_link`, `20260925090000_participant_portal`, `20260926100000_volunteer_shifts`, `20260926140000_portal_settings` and `20260927090000_teams_judging` (untracked as of last check); many files are modified/uncommitted, nothing from Steps 1 to 3 is committed yet.
  `.gitignore` covers secrets, build output, Android generated files, `*.apk`, `_*.mjs`, `.claude/*` except `launch.json`.
- Auth rate limiter: 30 per 15 min in production, 500 otherwise.

---

## 8. Android (Capacitor 8) without Android Studio

- appId `com.eventkarwalo.app`, webDir `dist`, plugins core/cli/android/preferences. `isNative` in `frontend/src/native.ts`.
- Native login sends `X-Client: native`; backend returns the refresh token in the body; the app stores it in Preferences and
  posts it to `/auth/refresh` and `/auth/logout`. Service worker is skipped when native. App opens at `/select-org`.
  `.env.android` (gitignored) sets `VITE_API_URL=https://eventkarwalo.onrender.com/api/v1`.
- Toolchain on `E:\Android`: `jdk21`, `sdk` (platform 36, build-tools 36.0.0, platform-tools), `gradle-8.14.3`,
  `GRADLE_USER_HOME=E:\Android\gradle`. `frontend/android/local.properties` is machine-specific/ignored.
- Build (Git Bash):
  ```bash
  cd frontend
  export JAVA_HOME=/e/Android/jdk21 ANDROID_HOME=/e/Android/sdk GRADLE_USER_HOME=/e/Android/gradle
  npm run build:android
  cd android && /e/Android/gradle-8.14.3/bin/gradle.bat assembleDebug -q
  cp app/build/outputs/apk/debug/app-debug.apk /e/EventKarwalo/EventKarwalo-debug.apk
  ```
  The phone must reinstall the APK to get frontend changes. Latest APK includes Steps 1 to 3 (built 2026-09-24).
- See `docs/android.md`.

---

## 9. Traps already hit (do not repeat)

1. **Prisma shadow DB = live DB wiped the dev database.** Never point a shadow DB at the real URL. Non-interactive
   `prisma migrate dev` refuses anyway: hand-write the migration SQL, then `prisma migrate deploy`.
2. **Prisma `generate` EPERM** on Windows: the running backend locks the engine DLL. Stop the backend first.
3. **SQL NULL trap:** `key: {not: 'x'}` drops rows where key IS NULL. Use `OR:[{key:null},{key:{not:'x'}}]`.
4. **React Query key collisions:** one shape per key. A Dashboard and Roles/People sharing `['roles', orgId]` with different
   data shapes caused `t.find is not a function`. Use the shared hooks (`useMembers`, `useOrgRoles`). All top-level routes have
   `errorElement: <RouteError/>`.
5. **Compound unique with NULL ownerId** (platform theme) can't be used in a Prisma `where`; use `findFirst` then update/create.
6. **Bash tooling:** backticks/quotes in heredocs and `node -e` get mangled. Use the Write/Edit tools, or a quoted heredoc
   (`<<'EOF'`) for simple content, or write a Python script to a temp file via Write. Long heredocs containing many quotes have
   failed with "unexpected EOF": prefer Write.
7. `npm` on this machine sometimes segfaults: just retry.
8. **Browser-pane screenshots often time out:** verify with DOM checks (`javascript_tool`, `get_page_text`); retry a screenshot
   at scale 0.5 occasionally works.
9. Analytics once counted feedback as registrations: filter by purpose REGISTRATION.
10. Auth limiter/public limiter can break chained test runs (see section 6).
11. Mobile layout: use `minmax(0,1fr)` for grid columns holding wide tables; page headers must wrap; no `viewport-fit=cover`.
12. Formula parser depth counter once rejected 3 nested parens; fixed with a `nest()` helper: keep unit tests for it.
13. Both form-engine copies (backend/frontend) and both formula copies must be edited together.
14. When a directory search and a date filter both used `OR`, one overrode the other: combine with `AND` arrays.

---

## 10. Suggested next actions for a new session

1. Ask the owner to confirm the **payments** decisions (Razorpay or Stripe; test keys; payment as a form field or as part of
   registration), then build: provider adapter, `Payment` model + migration, webhook with signature check, "pending payment"
   registration state, refunds/receipts, tests using the provider's test mode. Keep the backend authoritative (server computes
   the amount from calculated fields/option amounts; never trust the client amount).
2. Help the owner **commit and push** (review `git status`, commit migrations, then Steps 1 to 3), then redeploy Render and Vercel.
3. Optional polish from the gaps list in section 5.
4. After any change: run typecheck, unit tests, relevant API suites, verify in the browser at desktop and 375px width,
   update `docs/` and this file, and rebuild the APK if the frontend changed.

## 11. Where the full history is

The complete prior conversation transcript (for detail beyond this summary) lives on the original machine at
`C:\Users\nites\.claude\projects\E--EventKarwalo\a8208852-ebdd-4835-a4b7-7fbda77c76eb.jsonl`, and persistent Claude memory
notes at `C:\Users\nites\.claude\projects\E--EventKarwalo\memory\` (architecture constraints; never use the live DB as a Prisma
shadow). Those are local to this PC/account; this file is the portable copy.
