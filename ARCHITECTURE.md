# Event Karwalo: Architecture

How the whole system is built, section by section. For setup commands see `docs/setup.md`; for the feature-level details behind each section see the files listed in [Further reading](#further-reading).

## Contents

1. [What it is](#1-what-it-is)
2. [Hard rules](#2-hard-rules)
3. [Technology](#3-technology)
4. [Repository layout](#4-repository-layout)
5. [Backend](#5-backend)
6. [Data model](#6-data-model)
7. [Identity, permissions and tenancy](#7-identity-permissions-and-tenancy)
8. [Configuration layers: feature flags and themes](#8-configuration-layers-feature-flags-and-themes)
9. [Event management modules](#9-event-management-modules)
10. [The vendor marketplace](#10-the-vendor-marketplace)
11. [Quotations, payment plans and vendor verification](#11-quotations-bids-and-offers)
12. [Payments, escrow and payouts](#12-payments-escrow-and-payouts)
13. [Notifications, reports and analytics](#13-notifications-reports-and-analytics)
14. [Platform administration](#14-platform-administration)
15. [Frontend](#15-frontend)
16. [Look and feel](#16-look-and-feel)
17. [Offline and Android](#17-offline-and-android)
18. [Security](#18-security)
19. [Background work](#19-background-work)
20. [Testing](#20-testing)
21. [Configuration and deployment](#21-configuration-and-deployment)
22. [Known limits](#22-known-limits)
23. [How to extend it](#23-how-to-extend-it)
24. [Further reading](#further-reading)

---

## 1. What it is

Event Karwalo is an event operating system with a vendor marketplace attached.

- **Event management** for colleges, companies, NGOs and communities: events and sub-events, registration forms, tasks and shifts, schedule, QR check-in that works offline, certificates, judging, analytics, and a customizable public event page.
- **Vendor marketplace**: DJs, caterers, photographers and other service providers publish profiles; customers either message them directly or post a request and compare bids. Chat, quotes and payment all stay on the platform, which takes a commission.
- **Platform administration** for the people who run the whole system: approvals, disputes, payouts, reports, feature switches and an activity log.

Who uses it:

| Person | Where they work |
| --- | --- |
| Organizer, event manager, volunteer, judge, speaker | An organization workspace, `/o/:orgSlug/...` |
| Participant | Public event pages and forms. No account needed. Optionally a personal area at `/me` |
| Customer (hiring vendors) | `/home`, `/requests`, `/bookings`, `/messages` |
| Vendor | `/vendor/...` |
| Super admin | The same workspace, plus `/o/:orgSlug/platform` and `/o/:orgSlug/marketplace` |

---

## 2. Hard rules

These constraints shape every decision. They are not negotiable per feature.

1. **Two independent apps.** `frontend/` and `backend/` share no code. Permission keys, feature flags and the theme schema are duplicated on purpose. The backend is authoritative; the frontend copy only decides what to show.
2. **Express, not Nest.** A plain Express 5 app with modules as folders.
3. **Prisma and PostgreSQL.** Migrations are hand-written SQL applied with `prisma migrate deploy`. Never run `migrate reset`, and never point a shadow database at a live database.
4. **Controlled design tokens only.** Organizations and events customize colour, font, radius, density and mode through a fixed schema. Arbitrary CSS or HTML is never accepted.
5. **Every mutation is audited.** State changes write an `AuditLog` row with actor, organization, event, action and metadata.
6. **Feature flags gate modules.** A switched-off module has no screens and no working API.
7. **Permissions are checked on the server** for every request. Hiding a button is never the protection.

---

## 3. Technology

| Layer | Choice |
| --- | --- |
| Backend | Node.js 20+, TypeScript, Express 5, Prisma 6, Zod 4, helmet, express-rate-limit, multer, bcryptjs, jsonwebtoken, cookie-parser |
| Database | PostgreSQL (any host; Supabase works, see [Configuration](#21-configuration-and-deployment)) |
| Files | Cloudinary (signed uploads) |
| Email | A provider interface: `log` (development), `resend`, `none` |
| Payments | A provider interface: `test` (no real money), `none`. A real gateway plugs into the same interface |
| Frontend | React 19, Vite 6, TypeScript, Tailwind CSS 4, shadcn-style components on `@base-ui/react`, TanStack Query, React Router 7, Zustand, React Hook Form with Zod, dnd-kit, Lucide icons |
| Offline | Dexie (IndexedDB), a sync queue, `qr-scanner` |
| Mobile | Capacitor 8 (Android wrapper around the same web app) |

---

## 4. Repository layout

```
EventKarwalo/
  ARCHITECTURE.md        this file
  CONTEXT.md             running project notes and decisions
  .env.example           every environment variable, documented
  docs/                  feature-level documentation
  backend/
    prisma/              schema.prisma, hand-written migrations, seed scripts
    src/
      main.ts            starts the server and the background sweeps
      app.ts             middleware and route mounting
      config/env.ts      validated environment
      common/            http-error, error handler, authenticate, require-permission, csv
      database/prisma.ts the shared Prisma client
      modules/           one folder per feature (see section 5)
    test/                unit tests (*.test.ts) and API smoke tests (api-smoke-*.mjs)
  frontend/
    index.html           includes the pre-paint appearance script
    src/
      main.tsx           boots the theme and the app
      routes/router.tsx  every route, lazily loaded
      layouts/           organization shell, mobile tab bar
      components/        shared UI: sidebar, top bar, theme menu, dashboard blocks, art
      features/          one folder per feature (see section 15)
      stores/            session, current organization, appearance
      theme/             theme engine and schema
      db/, sync/         offline storage and sync
      api/               the fetch client and response types
```

---

## 5. Backend

### 5.1 Request path

```mermaid
flowchart LR
  C[Client] --> H[helmet, CORS, JSON, cookies]
  H --> R{Route group}
  R -->|/public| P[Public router: rate-limited, whitelisted data]
  R -->|/auth| A[Auth router]
  R -->|everything else| AU[authenticate: verifies the access token]
  AU --> G[requirePermission: org, event and sub-event come from URL params]
  G --> S[Service: validates with Zod, talks to Prisma]
  S --> AL[audit and notify]
  S --> E[errorHandler: HttpError becomes a JSON error]
```

- **Routers** only parse and validate input (Zod), call a service, and shape the response.
- **Services** hold the rules and talk to Prisma. Handlers are wrapped in `handler()` so thrown `HttpError`s become `{ error: { code, message } }`.
- **Context comes from the URL**, never the body: `:orgId`, `:eventId`, `:subEventId`.
- Errors: `HttpError.badRequest | unauthorized | forbidden | notFound | conflict`.

### 5.2 Route map

```
/api/v1
  /auth                                  register, login, refresh, logout, me
  /public                                events, forms, certificates verification, vendors, marketplace status, availability
  /organizations                         create/list orgs, members, roles, audit, theme
  /organizations/:orgId/events           events, and under each :eventId:
      /forms /collections /tasks /shifts /teams /judging /portal /schedule
      /announcements /public-page /qr /attendance /live /certificates /analytics
  /organizations/:orgId/uploads          signed upload parameters
  /platform                              super-admin: permissions, system roles, theme, overview, organizations,
                                         users, feature-flags, activity, and /marketplace/*
  /me                                    the signed-in person's own registrations, tasks, judging
  /vendors                               vendor profile, packages, photos, areas, earnings, payout account,
                                         availability, saved vendors, /vendors/me/kyc (verification)
  /conversations                         chat
  /requirements                          requests, quotations (bids), coverage, /quote-rules
  /bookings                              offers, pay the next phase, /pay/verify, completion, cancellation, disputes, receipts
  /webhooks                              payment gateway callbacks (raw body, signature-checked)
  /reviews                               reviews and vendor replies
  /notifications                         inbox, preferences
  /reports                               flag a vendor, request, review or chat
```

### 5.3 Module folders (`backend/src/modules`)

| Group | Modules |
| --- | --- |
| Identity and access | `auth`, `users`, `rbac`, `roles`, `permissions`, `organizations`, `audit` |
| Configuration | `feature-flags`, `themes` |
| Event management | `events`, `sub-events`, `forms`, `submissions`, `collections`, `records`, `tasks`, `shifts`, `assignments`, `teams`, `judging`, `schedule`, `announcements`, `attendance`, `qr`, `certificates`, `feedback`, `portal`, `public-events`, `analytics`, `uploads` |
| Marketplace | `vendors`, `kyc` (vendor verification), `chat`, `requirements` (requests, quotations, payment plans), `bookings` (offers, phased payments, refunds, payouts, webhooks), `reviews`, `notifications`, `reports`, `marketplace` (admin extras, analytics, the rules) |
| Platform | `platform` |

---

## 6. Data model

Defined in `backend/prisma/schema.prisma`. Grouped by area:

- **Identity:** `User`, `RefreshToken`, `Organization`, `OrganizationMember`, `Role`, `Permission`, `RolePermission`, `UserRoleAssignment`.
- **Configuration:** `FeatureFlag` and `ThemeConfig`, both keyed by `level` (`PLATFORM`, `ORGANIZATION`, `EVENT`, `SUB_EVENT`) and an `ownerId`.
- **Events:** `Event`, `SubEvent`, forms and submissions, collections and records, tasks, shifts, teams, judging rounds and scores, schedule sessions, announcements, QR passes, attendance, certificate templates and issued certificates.
- **Marketplace:** `VendorProfile`, categories, packages, portfolio items, service areas, `VendorUnavailableDate`, `VendorPayoutAccount`, `SavedVendor`, `Conversation`, `Message`, `ContactFlag`, `ServiceRequirement`, `Bid`, `BidRevision`, `Booking`, `Payment`, `Payout`, `Review`, `Notification`, `MarketplaceStrike`, `Report`, `PlatformSetting`.
- **Audit:** `AuditLog` (actor, org, event, action, entity, metadata, time).

Conventions: ids are cuid strings; money is stored as **whole rupees** in `Int`; commission is in **basis points** (100 bps = 1%); dates are `DateTime` in UTC, and vendor availability is keyed by **India (IST) calendar day**.

---

## 7. Identity, permissions and tenancy

### Authentication
- Short-lived **access token** (JWT, default 15 minutes) held in memory by the frontend.
- A rotating **httpOnly refresh cookie** (default 30 days). Deactivating a user deletes their refresh tokens and blocks sign-in.
- Passwords are hashed with bcrypt; 8 characters minimum.

### Authorization (RBAC)
- A **permission** is a key such as `event.update`. A **role** is a set of permissions. A person can hold several roles.
- Each role assignment has a **scope**: `GLOBAL`, `ORGANIZATION`, `EVENT`, `SUB_EVENT` or `ASSIGNED_ONLY`.
- `requirePermission(key)` reads `orgId`, `eventId` and `subEventId` from the URL, asks `authorize()`, and returns an allow/deny plus an `assignedOnly` flag. With `assignedOnly`, the handler must filter to the person's own items (a volunteer sees only their tasks).
- **Platform-level** permissions (such as `platform.manage`) come from `GLOBAL` assignments, because platform routes have no `:orgId`.

### Tenancy
Every organization-level request is checked against the organization in the URL, so one organization can never reach another's data. Public pages only return what an organizer chose to publish.

### Not part of RBAC
Marketplace roles are relationships, not permissions: a **customer** is whoever posted a request, a **vendor** is whoever owns a `VendorProfile`. Those rules are in the services (for example, only the two people in a chat can read it).

---

## 8. Configuration layers: feature flags and themes

Both resolve through the same hierarchy: **code default, then platform, then organization, then event**. The later level wins.

- **Feature flags** (14 keys, such as `forms_enabled`, `marketplace_enabled`, `payments_enabled`). `resolveFeatureFlags({orgId, eventId})` returns the effective set. The super admin changes platform values under Platform admin, Switches.
- **Themes** are controlled tokens only: primary, secondary and accent colours, heading and body font, radius, density, mode, logo and cover. `resolveTheme()` merges the layers. The frontend turns tokens into CSS variables.

A person's own light/dark mode and accent palette sit on top of this for the app and public pages (see [Look and feel](#16-look-and-feel)). Branded event pages ignore it.

---

## 9. Event management modules

Each module has its own documentation under `docs/`. Summary:

| Module | What it does |
| --- | --- |
| Events and sub-events | A tree: event, then sub-events (sessions, rounds, tracks). Statuses `DRAFT`, `PUBLISHED`, `LIVE`, `COMPLETED`, `ARCHIVED`. Cloneable as drafts |
| Forms | A multi-step form engine with conditional logic, file upload and signatures; versioned so publishing never breaks old responses. Used for registration, feedback and anything else |
| Submissions | Responses, approval states, reference codes. Participants register without an account |
| Collections | User-defined tables (teams, sponsors, rooms) with filters, bulk edit and CSV export |
| Tasks, shifts, assignments, teams | Work assignment; volunteers see only their own |
| Schedule | Sessions by time, room and person, with conflict detection |
| QR and attendance | Opaque QR tokens issued on approval, scanned at the door or per session, with live dashboard |
| Certificates | Template designer, bulk issue, public verification by code, revoke |
| Judging | Rounds, judges, scoring |
| Announcements | Messages to participants |
| Public page | A block-based microsite per event, with a visual page builder (`docs/public-page.md`) |
| Participant portal | A signed-in personal view of registrations, passes and tasks |
| Analytics and feedback | Registrations over time, attendance by session, ratings |

---

## 10. The vendor marketplace

Switched on by the `marketplace_enabled` platform flag. Everything below is hidden and returns 404 when it is off.

### 10.1 Vendors
- **Profile:** business name, tagline, about, logo, cover, city, base pin code, years, team size, languages, rates, categories (14 starter service categories), packages, photos, **service areas** (6-digit pin codes or 3-digit prefixes).
- **Statuses:** `PENDING` (new), `ACTIVE` (live), `SUSPENDED` (hidden), `BLOCKED`. An admin approves; a **Verified** badge is a separate manual decision. Separately, a vendor completes **KYC** (identity details and documents, section 11.7) before they can send quotations.
- **Contact guard** (`modules/vendors/contact-guard.ts`) rejects phone numbers, emails, links, social handles and payment IDs in every free-text field, in chat and in quotations. Repeated attempts are logged and can lead to strikes.
- **Availability:** a vendor blocks days; a paid job also makes the day busy. Busy vendors are not shown or notified of requests for that day and cannot be asked for a package on it. The public profile shows a read-only month.
- **Slugs** are unique; `join`, `saved`, `how-it-works`, `me` and `categories` are reserved.

### 10.2 Discovery
- Public directory with filters (service, pin code, verified), search and sort. "Top rated" uses a smoothed score so one 5-star review does not outrank a long record.
- Public profile with packages, work, areas, availability, reviews, and a pin-code check.
- Customers can **save** vendors, **report** them, or **message** them directly.

### 10.3 Chat
Polling-based (every 4 seconds in a thread, 15 seconds for the inbox). Only the two participants can read a thread; others get 404. Messages go through the contact guard. A **package request** opens a chat with the package, date and guests filled in. Admins can read a chat only through a report, and that is audited.

### 10.4 Reviews
Only a completed booking can be reviewed, once, within 60 days, by the paying customer. The vendor can reply once. Admins can hide and restore. A cached rating lives on the vendor.

### 10.5 Marketplace rules and strikes
`MarketplaceStrike` records rule-breaking: asking for bids then ignoring them (`IGNORED_BIDS`), not paying (`UNPAID_BOOKING`), vendor cancelling paid jobs, contact attempts. Three customer strikes in 90 days pause posting for 14 days; three vendor cancellations in 90 days suspend the vendor automatically.

---

## 11. Quotations: bids and offers

There are two ways a quotation reaches a customer. Both use the same structure, whole-rupee prices and the contact guard, and both need an **approved vendor** while the platform requires verification (section 11.6).

### 11.1 The two paths

```mermaid
flowchart TD
  subgraph Open request
    R[Customer posts a request] --> M[Matching vendors are notified]
    M --> B[Vendors send quotations and can revise them until the deadline]
    B --> F[Customer filters, sorts and compares, then accepts one]
  end
  subgraph Direct
    CH[Customer messages a vendor] --> OF[Vendor sends a quotation in the chat]
    OF --> ACC[Customer accepts it]
  end
  F --> BK[Booking: AWAITING_PAYMENT, fee and payment plan frozen]
  ACC --> BK
```

### 11.2 A request (`ServiceRequirement`)
| Field | Rule |
| --- | --- |
| Category, title, details | Title at least 5 characters; details pass the contact guard |
| Event date | At least one day away |
| Pin code, city | Pin is 6 digits and drives matching |
| Guests, budget range | Optional; budget minimum must not exceed maximum |
| Bidding deadline | Between 1 hour and 30 days from now, and before the event |

- **Matching:** the vendor offers the category, serves the pin code (exact, or by 3-digit prefix), is `ACTIVE`, and is free that IST day (not blocked, no committed job).
- **Limits:** a customer can have 5 open requests at a time.
- **Editing:** the poster can edit wording, budget and guests, and can **extend** the deadline (never shorten; at most to the event date or 30 days out). Bidders are told.
- **Statuses:** `OPEN`, `AWARDED`, `CLOSED`, `EXPIRED`. After the deadline the poster has 3 days to choose; otherwise it expires, and ignoring bids earns a strike.
- **Coverage hint:** while posting, the customer sees how many vendors serve the area and how many are free on the date.

### 11.3 What a quotation contains

The code lives in `modules/requirements/quotation.ts`. It is stored as JSON in `details` on a `Bid`, on each `BidRevision`, and on the `Booking` it becomes.

| Part | Rule |
| --- | --- |
| **Items** | 1 to 15 lines: name, optional note, quantity (1 to 100,000), unit (`EACH`, `PER_HOUR`, `PER_DAY`, `PER_PERSON`, `PER_PLATE`, `FIXED`), unit price |
| **Discount** | Whole rupees, not more than the items add up to |
| **Included / not included** | Up to 12 and 8 short phrases |
| **Terms** | Optional, up to 800 characters |
| **Valid until** | Optional; at least an hour away and at most 90 days; rounded to the minute. After it passes, the customer can no longer accept |
| **Payment plan** | See 11.4 |
| **Total** | Always **worked out by the server** from the items and discount. A total sent by a client is never trusted |

Every text field passes the contact guard. A quotation that is only a price (`amount` and a `note`) is still accepted, so older bids keep working; it simply has no breakdown and uses the platform's default plan.

### 11.4 The payment plan

The vendor proposes how they want to be paid, inside limits the admin sets (`PlatformSetting` key `marketplace_rules`, section 14):

| Limit | Default |
| --- | --- |
| Smallest first payment (`minAdvancePercent`) | 10% |
| Usual first payment when no plan is proposed (`defaultAdvancePercent`) | 30% |
| Most payments (`maxInstallments`) | 4 |
| Balance falls due this many days before the event when no plan is proposed | 7 |

A plan is a list of steps `{ label, percent, daysBeforeEvent }`. The first step is due **when the customer accepts** (no date). Each later step must be due strictly **closer to the event** than the one before, and the percentages must add up to exactly 100. When the booking is created the plan becomes `BookingInstallment` rows with amounts that add up to the price exactly (the last step takes the rounding). A later step that would already be due at acceptance is folded into the first.

### 11.5 A bid (`Bid`) and its revisions

| Field | Rule |
| --- | --- |
| Quotation | Items or a plain `amount`, as above |
| `note` | Optional message to the customer, up to 1,000 characters, contact-guarded |
| Uniqueness | One bid per vendor per request |
| Revisions | Every change is stored in `BidRevision`. Re-sending identical content adds nothing (compared with a key-order-independent `stable()` form, because the database reorders JSON keys) |
| Limit | A bid can be revised a limited number of times |

**What the customer sees.** Each vendor's name, city, verified badge, rating and review count, **nearness to the event** (same pin code, nearby, same region, further away), the full quotation, the price history (so a falling quote is visible), whether it has **expired**, and the number of revisions. The customer screen can **sort** (lowest price, best rated, nearest, most reviews, recently updated) and **filter** (verified, rated 4+, nearby, within budget, still valid), expand any quotation in full, **compare up to three side by side**, and finalise one. The server returns everything; filtering and sorting are done in the browser.

**What other vendors see** is an admin choice (`bidVisibility`):

| Mode | Other vendors see |
| --- | --- |
| `off` (default) | Only how many bids there are and the lowest and highest price |
| `anonymous` | Each other quotation (price, item names, number of inclusions, number of payments, validity, revisions) without who sent it |
| `full` | The same, with the vendor's name, badge and rating |

The customer always sees every quotation sent to them, whatever the setting.

**Accepting** (`requirements.accept`): refused if the quotation has expired. Otherwise the other bids are rejected, the request becomes `AWARDED`, a booking is created in `AWAITING_PAYMENT` carrying the quotation, the plan and the frozen fee, a chat is opened (or reused), and the customer is taken to the booking to make the first payment.

### 11.6 An offer (`Booking` in `OFFERED`)
Sent by a vendor from a chat (`POST /bookings/offers`). It has a title (3 to 100 characters), an optional message, an event date at least a day away, and either a plain `amount` or a full quotation with a payment plan (same rules as a bid). It is valid for **7 days**; the customer accepts or declines and the vendor can withdraw it. Accepting moves it to `AWAITING_PAYMENT`.

### 11.7 Vendor verification (KYC)

Switchable by the admin (`kycRequired`, on by default). While on, a vendor must be **approved** before they can send a bid or an offer (the API answers `403 KYC_REQUIRED`). Code: `modules/kyc`.

- **Details:** type of business (individual, proprietorship, partnership, company or LLP), legal name, PAN, optional GSTIN, registered address, pin code, contact person, mobile and email. PAN, GSTIN, pin and mobile formats are validated.
- **Documents:** PAN card and address proof for everyone, business registration for partnerships and companies, a GST certificate if a GSTIN is given. JPG, PNG or PDF, up to 3 MB; the file signature is checked, not just the name. One file per kind; a new upload replaces the old.
- **Payout account** (UPI or bank) must also be saved before submitting.
- **Storage:** the PAN is **AES-256-GCM encrypted** and only a masked hint (`AB******4F`) is ever returned to the vendor. Documents are encrypted and stored in the database, and are served only to their owner and to platform admins, from an authenticated address, never cached.
- **States:** `DRAFT` to `SUBMITTED` to `APPROVED`, `REJECTED` or `CHANGES_REQUESTED`. While submitted or approved the vendor cannot edit. After a rejection or a request for changes they can edit (which returns it to a draft) and submit again. Rejecting or asking for changes needs a note the vendor reads.
- **Audit:** saving, uploading, submitting, every admin look at a submission or a document, and every decision are audited. The vendor is notified of the decision.

### 11.8 What is frozen at agreement
When a bid or offer is accepted, the booking stores:

- `commissionBps`: the vendor's own rate if set, otherwise the platform default (**10%**, maximum **50%**).
- `commissionAmount` and `vendorAmount`: computed on the **full price**.
- The quotation (`details`) and the payment plan (installments, with their amounts and due dates).

Later changes to the rate or to the rules never touch existing bookings. The payment gateway's own fee is **not** added to the customer's price; it is absorbed within the platform commission.

---

## 12. Payments, escrow and payouts

### 12.1 Principles
- The **customer pays the platform**, never the vendor. The platform holds the money until the work is done.
- The **vendor bears the commission**; the customer is never charged on top of the quoted price.
- A customer pays in **phases** set by the quotation: usually an **advance** when they accept, then the **balance** shortly before the event, or several phases.
- Payments sit behind the `payments_enabled` flag and a **provider interface** (`modules/bookings/payments.ts`):

```ts
interface PaymentProvider {
  name: string;
  test: boolean;                        // true means no real money moves; the UI says so
  mode: 'direct' | 'checkout';
  charge(...): Promise<{ providerRef: string }>;                     // direct: money taken at once
  createOrder?(...): Promise<{ orderId; publicKey; amountPaise; currency }>;  // checkout: customer pays in the gateway's window
  verifyPayment?(...): boolean;   // checks the signed receipt the browser hands back
  verifyWebhook?(rawBody, signature): boolean;
  refund(input: { providerRef: string; amount: number }): Promise<{ providerRef: string }>;
}
```

Two providers exist: **`test`** (direct, no real money, development only) and **`razorpay`** (checkout; see `docs/payments.md`). Another gateway is one more implementation of this interface.

### 12.2 Booking states

```mermaid
stateDiagram-v2
  [*] --> OFFERED: vendor sends an offer
  [*] --> AWAITING_PAYMENT: customer accepts a bid
  OFFERED --> AWAITING_PAYMENT: customer accepts (fee and plan frozen)
  OFFERED --> CANCELLED: declined, withdrawn, or expires after 7 days
  AWAITING_PAYMENT --> CONFIRMED: first payment made, more to come
  AWAITING_PAYMENT --> PAID: first payment covers everything
  AWAITING_PAYMENT --> CANCELLED: first payment not made within 48 hours (customer strike)
  CONFIRMED --> PAID: last payment made
  CONFIRMED --> CANCELLED: cancelled (tiered refund), or a later payment missed
  CONFIRMED --> DISPUTED: either side raises a problem
  PAID --> COMPLETED: customer confirms, or automatically 3 days after the event
  PAID --> CANCELLED: cancelled (tiered refund)
  PAID --> DISPUTED: either side raises a problem
  DISPUTED --> COMPLETED: admin releases to the vendor
  DISPUTED --> CANCELLED: admin refunds the customer
  COMPLETED --> [*]
  CANCELLED --> [*]
```

`CONFIRMED` means the advance is in and the date is held (the vendor is treated as busy that day), but money is still owed. The work cannot be marked done until every phase is paid.

### 12.3 The money, step by step
1. **Pay the next phase** (`POST /bookings/:id/pay`). Phases must be paid **in order**. With the `test` provider the money is "taken" at once: the phase is claimed with a conditional update first, so a double click cannot charge twice. With a **checkout** provider (Razorpay) the call creates an order (a `PENDING` `Payment`) and returns what the browser needs to open the gateway's window.
2. **Confirm.** The browser sends the signed receipt to `POST /bookings/:id/pay/verify`, and the gateway also calls `POST /webhooks/razorpay`. Both end in `confirmCheckoutPayment`, which claims the phase atomically, so it is safe to run twice. If money arrives that nothing needs (a duplicate, or the booking was cancelled meanwhile) it is **refunded at once** and audited.
3. **Hold.** After the first phase the booking is `CONFIRMED` (or `PAID` if that was everything). The vendor is notified, with what they will receive.
4. **Release.** Once every phase is paid and the event date has passed, the customer presses **Confirm work is done**, or the system completes it **3 days after the event** unless a dispute exists. In one transaction the booking becomes `COMPLETED` and a `Payout` is created for the vendor's share of what was actually paid (`vendorAmount x net paid / amount`, which is exactly `vendorAmount` when fully paid).
5. **Payout.** An admin sends the money from the platform's bank or UPI and records the bank reference (`POST /platform/marketplace/payouts/:id/paid`). The payout becomes `PAID`.
6. **Vendor details.** Vendors save a UPI id or bank account once. The details are encrypted with **AES-256-GCM** (`PAYOUT_ENCRYPTION_KEY`) and write-only: the API only returns a hint such as `UPI ab***@okaxis`. An admin can reveal the full details for one payout, and each reveal is audited.

### 12.4 Cancellations, refunds and disputes

The refund tiers are set by the admin (default below). The customer sees the exact figure before confirming a cancellation (`cancelPreview`).

| Situation | Result |
| --- | --- |
| Customer cancels with **14 or more days** to go | 100% of what was paid comes back |
| Customer cancels with **7 to 13 days** to go | 50% of what was paid comes back |
| Customer cancels with **less than 7 days** to go | Allowed, nothing comes back |
| Customer tries on or after the event day | Refused; they open a dispute instead |
| Vendor cancels a committed booking | Customer gets **100%** back, whenever; the vendor gets a strike (three in 90 days suspend them) |
| First payment not made within 48 hours | Cancelled by the system; customer strike. A reminder goes out a day before |
| A later phase is more than 24 hours overdue | Cancelled by the system, the tiered refund applies, customer strike. A reminder goes out a day before it falls due |
| Offer not answered in 7 days | Cancelled by the system |
| Dispute on a committed booking | Money frozen; an admin chooses **release to vendor** (their share of what was paid) or **refund the customer** (all of it) |

A partial refund leaves the `Payment` as `PARTIALLY_REFUNDED` with `refundedAmount`; a full one marks it `REFUNDED`. Unpaid phases are marked `CANCELLED`.

### 12.5 Receipts and visibility
`GET /bookings/:id` returns the booking with its quotation, phases, what is paid and what is left, a timeline built from the audit log, the payment lines (each labelled with its phase) for the customer or the payout for the vendor, and a numbered receipt (`EK-<year>-<id>`). It is a record of payment, not a tax invoice. Only the customer and the vendor can see it; anyone else gets 404. The vendor also sees what is **held for them so far**.

### 12.6 What a real launch still needs
The Razorpay provider is written and unit-tested against a stubbed gateway, but it has **not** been run against Razorpay's live API. Before going live: test mode end to end with real keys and a public webhook address (`docs/payments.md`), the business's gateway account and KYC with Razorpay, automatic vendor payouts (today they are manual; Razorpay Route is the usual next step), tax invoicing, and a legal and accounting review of holding customer funds and of the refund terms.

---

## 13. Notifications, reports and analytics

- **Notifications:** an in-app inbox with a bell in the top bar, plus email through a provider interface. Chat emails are throttled to one per conversation until read. Users can switch email off. Types include new leads, bids, offers, payments, payouts, bidding closed, requests updated or removed, report outcomes and status changes.
- **Reports:** anyone signed in can flag a vendor, request, review or chat they can see (off-platform dealing, fake, abusive, spam, unsafe, other). Admins work a queue, can look at the item, and resolve or dismiss, optionally hiding or blocking the vendor, hiding the review, or closing the request in one step. The reporter is told it was looked at.
- **Marketplace analytics** (`modules/marketplace/analytics.service.ts`): KPIs, request-to-paid funnel, daily trends, supply and demand by service, uncovered pin-code areas, top vendors, and a watchlist of leak signals. A few queries use `$queryRaw` with standard SQL.
- **Event analytics:** registrations over time, attendance by session, task progress, rating distributions.

---

## 14. Platform administration

For people holding `platform.manage`. Lives at `/o/:orgSlug/platform` and `/o/:orgSlug/marketplace`.

| Area | Purpose |
| --- | --- |
| Overview | An attention list (vendors to approve, open reports, disputes, payouts to send) and platform numbers |
| Organizations | Search; deactivating hides an organization's public pages and events |
| People | Search; deactivating blocks sign-in and ends sessions. You cannot deactivate yourself |
| Switches | All feature flags with plain-language hints; changes are audited |
| Activity | A platform-wide audit log with search and filters |
| Permissions and system roles | The permission catalog and built-in roles |
| Appearance | The platform default theme |
| Marketplace: Analytics, Vendors, **Verification**, Requests, Reports, Money, Reviews and services | Approval and preview, the KYC review queue (details, documents, approve, reject or ask for changes), request oversight, report queue, commission and payments, disputes and payouts, **the marketplace rules** (who can see quotations, payment limits, refund tiers, whether verification is required), category management |

---

## 15. Frontend

### 15.1 Structure
- **`routes/router.tsx`** lists every route; pages are lazy-loaded. Route groups:
  - Public marketing and directory pages inside `PublicLayout`.
  - `/login`, `/register`.
  - Event microsites: `/e/:slug`, public forms `/f/:code`, certificate verification `/verify/:code`.
  - **Customer area** (`CustomerLayout`): `/home`, `/requests`, `/bookings`, `/messages`, `/vendors/saved`, `/notifications`.
  - **Vendor area** (`VendorLayout`): `/vendor/...`.
  - **Personal area** (`MeLayout`): `/me`.
  - **Organization workspace** (`OrgLayout`): `/o/:orgSlug/...`.
- **`features/`** has one folder per feature, each with its pages, an `*.api.ts` of TanStack Query hooks, and local components.
- **State:** server data in TanStack Query; small client state in Zustand (`session`, `org`, `appearance`). Forms use React Hook Form with Zod.

### 15.2 Shells
Every dashboard has the same three parts: a dark **sidebar** (`components/Sidebar.tsx`), a **top bar** (`components/AppTopBar.tsx`, holding the notification bell, the appearance menu and the account menu), and a phone **tab bar** (`layouts/MobileTabBar.tsx`). Shared blocks live in `components/dashboard.tsx`: `WelcomeBanner`, `StatTile`, `QuickActions`, `Panel`.

### 15.3 Registration and onboarding
`/register` first asks what the person wants to do (organize events, hire vendors, offer services, or just register for an event, which needs no account), then shows a short form. The choice decides where they land afterwards.

---

## 16. Look and feel

- **Tokens** are CSS variables (`--ek-*`) in `src/index.css`. The theme engine (`theme/theme-engine.ts`) overwrites the brand variables at runtime from the resolved theme.
- **Brand colour** stays orange. A second "stage" palette (ink, violet, pink, sun, mint, sky) powers public pages, banners and illustrations.
- **Light, dark and system** modes, and four accent palettes (Sunset, Ocean, Forest, Berry), are a personal preference saved in the browser (`ek-appearance`) and applied before first paint. The personal choice wins over an organization's colours in the app. Event microsites, public forms and the portal are pinned to the organizer's mode and brand.
- **Readable colours:** the CSS deepens the brand and status text colours slightly so small text meets 4.5:1 contrast, and lightens them in dark mode.
- **Illustrations** are hand-drawn SVG in `components/art/`: a hero scene, 14 category glyphs, empty-state scenes and 20 explainer scenes. No image files are needed, and they follow the theme.

See `docs/ui-design-and-qa.md`.

---

## 17. Offline and Android

- Check-in loads a **roster** onto the device (IndexedDB through Dexie). Scans are validated locally, saved, and queued.
- A **sync engine** (`src/sync`) uploads the queue when the connection returns, retries, and resolves conflicts: the earliest scan wins; revoked passes are flagged for a human, never silently accepted.
- **Android** uses Capacitor to wrap the same web app (`docs/android.md`). On the native app the root route opens the workspace directly.

---

## 18. Security

- helmet headers, strict CORS (`CORS_ORIGIN` list), JSON body limit 2 MB.
- Rate limits on public and write endpoints (looser in development).
- Server-side permission checks everywhere; organization isolation by URL context.
- QR passes are opaque tokens with no personal data.
- Passwords are bcrypt-hashed. Refresh tokens rotate and are revocable.
- **Payout account details, vendors' PAN and KYC documents** are AES-256-GCM encrypted (a separate derived key per purpose). In production, saving them is refused unless `PAYOUT_ENCRYPTION_KEY` is set. Documents are served only to their owner and to admins, never cached, and each admin look is audited.
- **Payments:** card and UPI details never touch our servers (the gateway's window handles them). A browser's payment receipt and every gateway webhook are accepted only after their signature is verified against the exact bytes received; webhooks are mounted before the JSON parser for that reason.
- The contact guard keeps conversations, quotes and payments on the platform.
- Chat content is private to its two participants; admin access is through reports only and is audited.
- Every state change writes an audit row.
- Uploads are signed per organization or vendor (Cloudinary); the API never accepts raw file paths.

---

## 19. Background work

`main.ts` runs one interval every **10 minutes**:

- `sweepRequirements()`: closes requests whose grace period passed and applies strikes for ignored bids. Also run lazily whenever requests are read.
- `sweepBookings()`: expires unanswered offers (7 days); reminds and then cancels bookings whose **first payment** is unpaid (48 hours); reminds a day before **later payments** fall due and cancels (with the tiered refund) when one is more than 24 hours late; and auto-completes fully paid bookings 3 days after the event, creating the payout for what was paid. Also run lazily whenever bookings are listed.

All of it uses conditional updates, so running twice, or from two server instances, does not double-apply.

---

## 20. Testing

| Kind | Command | What it covers |
| --- | --- | --- |
| Backend unit | `cd backend && npm test` | Contact guard, form engine, formulas, patch schemas, page blocks, seeds, quotation totals and payment plans, marketplace rules, the Razorpay provider (signatures, orders, refunds, against a stubbed gateway) and more |
| API smoke | `cd backend && npm run test:api` | 25 suites against a running backend with the demo seed: auth, RBAC, forms, public pages, check-in, certificates, vendors, chat, bids, **quotations**, **KYC**, bookings, **phase-wise payments and refunds**, reviews, notifications, analytics, extras, platform, demo data. Older suites run under the pre-quotation rules (`test/_rules.mjs`) and put the real ones back |
| Frontend unit | `cd frontend && npm test` | Sync and conflict logic, forms engine, and the quotation builder's checks (`features/quotes/quote-draft.test.ts`) |
| Types and build | `npx tsc --noEmit`, `npm run build` | Both apps |
| UI sweep | See `docs/ui-design-and-qa.md` | Overflow, broken images, empty pages and colour contrast on every route, at phone and desktop width, in light and dark |

Smoke tests create their own users and clean up after themselves. Run them one at a time or with short pauses, because the public rate limiter can trip on back-to-back runs.

---

## 21. Configuration and deployment

Environment variables (see `.env.example`):

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string (`sslmode=require` for hosted databases) |
| `JWT_ACCESS_SECRET`, `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL_DAYS` | Sessions |
| `QR_TOKEN_SECRET` | QR pass signing |
| `CORS_ORIGIN`, `APP_URL`, `PORT` | Networking and links in emails |
| `CLOUDINARY_*` | Image uploads |
| `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM` | Email |
| `PAYMENT_PROVIDER` | `test` (development only), `razorpay`, or `none` |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | The Razorpay gateway (`docs/payments.md`). The secret and the webhook secret stay on the server only |
| `PAYOUT_ENCRYPTION_KEY` | Encrypts vendor payout details, PANs and KYC documents; required in production |
| Frontend `VITE_API_URL`, `VITE_CLOUDINARY_CLOUD_NAME` | API address and image host |

**Database changes:** write the migration SQL by hand, then `npx prisma migrate deploy`. Stop the dev server before `prisma generate` on Windows. Production: `npm run deploy:db` (migrations plus the core seed). Demo seeds (`prisma:seed:vendors`, `prisma:seed:marketplace`) are development only.

**Two database modes (local and Supabase):** `backend/.env` holds both profiles; `npm run db:local` or `npm run db:supabase` copies the chosen one into `DATABASE_URL` and `DIRECT_URL` (the schema already declares `directUrl`). Restart the backend after switching. Each database has its own data and its own migration history, so run `npx prisma migrate deploy` once after first switching to a new one.

**Using Supabase:** it is plain PostgreSQL, so the code does not change. The datasource uses the pooled address (port 6543, `?pgbouncer=true&connection_limit=1`) as `DATABASE_URL` for the running app, and the direct address (port 5432) as `DIRECT_URL` for migrations. Keep Supabase's public data API off or locked with Row Level Security and no policies, because the backend is the only intended client.

---

## 22. Known limits

- The Razorpay provider has not been run against the live gateway yet; payouts to vendors are manual; no tax invoice.
- KYC is a document review by an admin: PAN and bank details are not verified against any government or bank service.
- Chat is polling, so messages take up to about 4 seconds to appear. No typing indicator, read receipts or attachments.
- A vendor with a paid job on a day is treated as busy for the whole day, so two events on one day are not supported.
- Email in production needs a tried and tested provider (Resend is written but not battle-tested).
- A deactivated user's current access token works until it expires (minutes).
- Push notifications, response-time analytics and analytics export are not built.

---

## 23. How to extend it

**Add a backend module**
1. Create `backend/src/modules/<name>/` with `*.routes.ts`, `*.service.ts` and `*.schemas.ts`.
2. Validate input with Zod in the route; keep rules in the service.
3. Guard routes with `authenticate` and `requirePermission(...)`, taking context from URL params.
4. Call `audit()` for every mutation.
5. Mount the router in `app.ts` (or under the events router).
6. If it needs a new permission, add it to the catalog and system roles, and copy the key to `frontend/src/config/permissions.ts`.
7. Add an `api-smoke-<name>.mjs` suite and add it to `test:api`.

**Add a database change**
Edit `schema.prisma`, hand-write the SQL under `prisma/migrations/<timestamp>_<name>/`, run `prisma migrate deploy`, then `prisma generate`.

**Add a feature flag**
Add the key to the backend constants, the frontend copy and the `FLAG_INFO` hints in `platform-admin.service.ts`.

**Add a payment gateway**
Implement `PaymentProvider` (`charge` for a direct gateway, or `createOrder`, `verifyPayment`, `verifyWebhook` for a checkout one, plus `refund`), register it in `bookings/payments.ts`, extend the `PAYMENT_PROVIDER` enum in `env.ts`, and keep `test: false`. The booking, phase and refund rules do not change.

**Add a frontend page**
Create it under `features/<name>/`, add a lazy route in `router.tsx`, add a nav item to the right shell, use the shared dashboard blocks and `EmptyState art=...`, and run the UI sweep in light and dark.

**Add an accent palette**
Add it to `PALETTES` in `stores/appearance.store.ts` and to the map in `frontend/index.html`.

---

## Further reading

| File | Topic |
| --- | --- |
| `docs/setup.md` | Install, run, demo accounts |
| `docs/rbac.md` | Permissions, roles, scopes |
| `docs/form-engine.md`, `docs/forms-sharing.md` | Forms |
| `docs/public-page.md` | Public event page and builder |
| `docs/participant-portal.md` | Participant area |
| `docs/qr-attendance.md` | QR passes and check-in |
| `docs/certificates.md` | Certificates |
| `docs/teams-judging.md` | Teams and judging |
| `docs/vendors.md` | The marketplace, phase by phase, including demo data and logins |
| `docs/payments.md` | Getting Razorpay test keys, the webhook, and trying a payment without real money |
| `docs/ui-design-and-qa.md` | Design system, themes, illustrations, QA sweep |
| `docs/android.md` | Android app |
| `CONTEXT.md` | Running decisions and traps |
