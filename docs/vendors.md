# Vendor marketplace (profiles, chat, requirements and bids, bookings and money, reviews, notifications, analytics)

Vendors (photographers, caterers, DJs, decorators...) are a third kind of person on the platform, next to organizers and participants.
A vendor is **not an organization**: it is a `VendorProfile` owned by one user. The same login can also run organizations and register for events.

The whole module sits behind the platform flag `marketplace_enabled` (off by default). While it is off, `/api/v1/public/vendors*`, `/api/v1/vendors/*`
and the `/vendors*` pages answer 404 / "coming soon". A super admin switches it on in **Marketplace** (workspace sidebar, `/o/:org/marketplace`).

## What exists

| Area | Where |
| --- | --- |
| Data | `ServiceCategory`, `VendorProfile`, `VendorCategory`, `VendorPortfolioItem`, `VendorPackage`, `VendorServiceArea` (migration `20261002100000_vendors`, 14 starting categories) |
| Backend | `backend/src/modules/vendors/*` (`vendors.service` owner actions, `public-vendors.service` directory, `vendors.routes` owner + platform admin, `contact-guard`, `vendor.schemas`) |
| Public pages | `/vendors` directory (filters live in the URL), `/vendors/:slug` profile, `/vendors/join` sign-up |
| Vendor dashboard | `/vendor` (overview checklist, profile, photos, packages, service areas) |
| Admin | `/o/:org/marketplace`: open/close the marketplace, approve / hide / block / verify vendors, manage categories |
| Demo data | `npm run prisma:seed:vendors` (5 vendors, password `EventKarwalo@123`) |
| Tests | `test/contact-guard.test.ts`, `test/api-smoke-vendors.mjs` (58 checks) |

## Rules built in

- A new profile is `PENDING` and **not public** until a platform admin approves it. `SUSPENDED` and `BLOCKED` need a written reason, which the vendor can read. A blocked vendor cannot edit.
- **No contact details are stored or shown.** A vendor has no phone, email or website field, and `contact-guard.ts` rejects phone numbers (digits, spaced, or spelled out), emails, links, social handles and "WhatsApp me" in every free-text field. The same guard is meant for chat messages in the next phase.
- **Serviceability by pin code.** A vendor lists 6-digit pin codes, or a 3-digit prefix to cover a whole postal area. `GET /public/vendors?pin=560001` returns only vendors serving it; a profile with `?pin=` says whether it serves that pin.
- Images must be Cloudinary uploads, in a per-vendor folder signed server-side. Limits: 24 photos, 12 packages, 80 service areas, 5 services.
- Public payloads are whitelisted: no owner id or email, no status note.

## Chat (phase 2)

- One thread per (customer, vendor), started from the vendor's profile ("Message"). Only the two sides can read it (anyone else gets 404). Customer inbox at `/messages`, vendor inbox at `/vendor/messages`.
- Every message goes through `contact-guard`: phone numbers, emails, links, social handles, UPI ids and payment apps are **refused** (not delivered) for both sides. Each refusal writes a `ContactFlag` row; 3 in 7 days writes an audit alert, and the admin vendor list shows each vendor's flag and conversation counts.
- A blocked vendor closes their threads. A refused first message creates no thread. Sending is rate-limited per user.
- Delivery is polling (4 s for an open thread, 15 s for lists and unread counts); it works on web and the Android app. Swap for SSE or a socket when volume needs it.
- API: `POST /conversations`, `GET /conversations?as=customer|vendor`, `GET /conversations/unread`, `GET /conversations/:id[?after=msgId]`, `POST /conversations/:id/messages`. Test: `test/api-smoke-chat.mjs` (36 checks).

## Requirements and bidding (phase 3)

Two ways to hire: contact a vendor directly (profile, packages, chat), or **post a request** and let vendors bid.

- Any signed-in person can post a request (`/requests/new`): service, title, details, event date, **event pin code**, optional guests and budget, and a bidding deadline (1 hour to 30 days, before the event). Max 5 open requests per person. Contact details in any text are refused.
- **Matching:** only ACTIVE vendors who offer that service and serve that pin code (exact, 3-digit prefix, or their base pin) see it, in `/vendor/leads`. Anyone else gets 404, including by direct link. Vendors see the poster as "Aarav S.", never an email.
- **Competition is anonymous:** a vendor sees how many bids there are and the price range, never who bid.
- **Bids can be revised until the deadline.** Every price is kept in `BidRevision` (max 10 revisions); the vendor sees their own history and the poster sees "revised N times". A bid can be withdrawn and placed again while bidding is open. After the deadline nothing can change.
- **Choosing:** the poster can accept any active bid at any time up to 3 days after the deadline. Accepting marks that bid ACCEPTED, the rest REJECTED, the request AWARDED, and opens a chat thread with the vendor with a confirmation message. (Booking and payment come next.) The poster can also close a request.
- **Strict rules:** if the poster does nothing for 3 days after the deadline the request EXPIRES and its bids are rejected. If vendors had bid, the poster gets a `MarketplaceStrike`; 3 strikes in 90 days pause new requests for 14 days. Expiry runs on a 10-minute timer and also whenever requests are read.
- API: `/requirements` (poster: `POST /`, `GET /mine`, `GET /:id`, `POST /:id/accept`, `POST /:id/close`; vendor: `GET /leads`, `GET /leads/:id`, `GET /my-bids`, `PUT|DELETE /:id/bid`). Test: `test/api-smoke-bids.mjs` (60 checks, including expiry and strikes).

## Bookings and money (phase 4)

Every deal ends as a **Booking**, so the platform can hold the money and take its commission. Two ways in:
- **From a bid:** accepting a bid creates the booking, already agreed and waiting for payment.
- **Direct:** a vendor makes an **offer** inside a chat (title, price, event date). The customer accepts or declines. Offers lapse after 7 days. Contact details are refused in offers too.

Lifecycle: `OFFERED` → `AWAITING_PAYMENT` (customer has 48 h) → `PAID` (held by the platform) → `COMPLETED` (customer confirms after the event date, or automatically 3 days after it) → a `Payout` is owed to the vendor. Also `CANCELLED` and `DISPUTED`.

- **Commission** is a percentage of the price (default 10%, set by an admin; a vendor can have their own rate; capped at 50%). It is **frozen on the booking when the price is agreed**, so later changes never touch existing deals. The customer sees only the price; the vendor sees the platform fee and what they will receive.
- **Payments sit behind a provider interface** (`bookings/payments.ts`). The `test` provider moves no money and exists only for development (default in dev, off in production). Payments need BOTH a configured provider and the admin switch (`payments_enabled`). With no provider, paying answers 503 and unpaid bookings never expire. To go live: add a gateway (e.g. Razorpay Route: create an order, confirm by webhook, pay vendors via linked accounts) and set `PAYMENT_PROVIDER`; the booking rules do not change.
- **Cancelling:** a customer can cancel a paid booking for a full refund until 3 days before the event, after that they must open a dispute. A vendor cancelling a paid job refunds the customer in full and earns a strike; 3 strikes in 90 days hide the vendor automatically. A customer who lets a booking go unpaid for 48 h gets a strike (3 strikes pause new requests).
- **Disputes:** either side can report a problem on a paid booking; the money stays held and an admin chooses *release to vendor* or *refund customer*.
- **Payouts:** completing a booking creates a pending payout (price minus commission). The admin sends the money from the bank and records the reference. Admin Money section: payments switch, default commission, held / owed / paid / earned / disputed totals, disputes to decide, payouts to send.
- API: `/bookings` (`GET ?as=`, `POST /offers`, `POST /:id/respond|withdraw|pay|complete|cancel|dispute`), admin under `/platform/marketplace` (`settings`, `finance`, `bookings`, `bookings/:id/resolve`, `payouts`, `payouts/:id/paid`, `vendors/:id/commission`). Test: `test/api-smoke-bookings.mjs` (67 checks).

## Reviews (phase 5)

- **Only the customer of a completed, paid booking can review it**, once, within 60 days of completion (`POST /reviews`). That is what makes the reviews trustworthy, and the public page labels each one "Booked on Event Karwalo".
- 1 to 5 stars and an optional comment (contact details refused). Reviewers appear as "Aarav S.", never an email.
- The vendor can reply **once**, publicly (`POST /reviews/:id/reply`), and sees their reviews at `/vendor/reviews`. Replies also refuse contact details.
- The profile shows the average, a 5-to-1 spread and the reviews (10 per page, `GET /public/vendors/:slug/reviews`). Directory cards show the rating and the directory can sort by **Top rated**. The average and count are cached on the vendor (`ratingAvg`, `ratingCount`) and recomputed whenever a review is added or hidden.
- **Moderation:** an admin can hide a review (a reason is required) or restore it, in the Marketplace page. Hidden reviews vanish from the public, the vendor inbox and the rating, and the customer's booking card stops showing them. Vendors cannot delete or hide reviews themselves.
- Test: `test/api-smoke-reviews.mjs` (42 checks).

## Notifications (phase 6)

Every person has an inbox (`/notifications`, or `/vendor/notifications` inside the vendor dashboard) and a bell with an unread count in the header (customers, vendors, and super admins in their workspace). Notifications are always kept in the app; the ones that matter are also **emailed**.

| Who | Told about | Email |
| --- | --- | --- |
| Vendor | a new request in their service and area; their bid accepted; not chosen; request closed or ended; a customer's offer accepted or declined; payment received; booking completed or cancelled; payout sent (with the bank reference); a new review; profile approved, hidden, blocked or verified | the important ones |
| Customer | a new bid; a bid changed (in-app only); **bidding closed, please choose within 3 days** (once); a vendor's offer; an offer withdrawn; booking cancelled; dispute decided; a vendor reply to their review; request expired | the important ones |
| Both | a new chat message: one notification and email per conversation, until read or 30 minutes pass (opening the chat marks it read); a problem reported on a booking | yes |
| Super admins | a new vendor to review; a dispute to decide | yes |

- `modules/notifications`: `notify()` never throws, so a notification problem cannot fail the action that caused it; email is sent in the background. Each person can switch emails off (`PUT /notifications/preferences`); in-app notifications stay.
- **Email provider interface** (`email.ts`): `EMAIL_PROVIDER=log` prints emails to the server console (default in development), `resend` sends through Resend (needs `RESEND_API_KEY` and `EMAIL_FROM`; written but **not yet tried against the real service**), `none` sends nothing (default in production). `APP_URL` sets where email links point.
- The "bidding closed" reminder is sent from the same housekeeping that expires requests (every 10 minutes and whenever requests are read), once per request (`closedNotifiedAt`).
- Polling (30 s) keeps the bell fresh on web and in the Android app. There is **no push notification** and no SMS or WhatsApp.
- API: `GET /notifications`, `GET /notifications/unread-count`, `POST /notifications/read` (`{ids}` or `{all: true}`), `GET|PUT /notifications/preferences`. Test: `test/api-smoke-notifications.mjs` (47 checks).

## Admin analytics (phase 7)

The Marketplace page in the workspace is now split into tabs: **Analytics** (the default), **Vendors**, **Money**, and **Reviews and services**. Analytics (`GET /platform/marketplace/analytics?days=7|30|90`, super admin only) is derived from existing tables and changes nothing:

- **Headline numbers:** requests, bids per request, bookings and average value, money paid in, work completed, commission earned, active / new / verified / waiting vendors, cancellation and dispute rates, average rating.
- **Funnel** for the requests posted in the period: posted, got a bid, bid accepted, paid, completed, with the carry-on percentage at each step, and a count of requests that ended with no bids at all.
- **Daily trends** (one column per day, zero days filled in): requests, bids, bookings, money paid in.
- **Supply and demand by service:** vendors, requests, bids per request, unanswered requests. Red or amber where a service has requests but no vendors, or requests nobody answered.
- **Areas that need vendors:** 3-digit pin-code areas where requests got fewer bids than requests, with how many vendors serve each. This is where to recruit.
- **Top vendors** by completed work.
- **Watchlist (leak signals, not proof):** vendors with contact details blocked in chat in the last 30 days (and the kinds), vendors with 5+ chats older than two weeks and no booking, and strikes in the last 90 days.
- Test: `test/api-smoke-analytics.mjs` (34 checks, comparing before and after a known scenario).

Limits: periods are in UTC days; the category and area breakdowns look at up to 5,000 requests and 5,000 active vendors in the period; there are no response-time or repeat-customer figures, and no export yet.

## Vendor flow completion (phase 8)

The missing pages and rules found by walking the vendor and bidding flows end to end. Migration `20261018100000_marketplace_extras`.

- **Earnings** (`/vendor/earnings`): paid out, on its way, held until the job is done, waiting for customer payment, platform fees, each payout with its fee breakdown. Dashboard overview now shows bids placed, upcoming jobs, waiting on customers, payout on its way.
- **Payout details** (UPI or bank account): write-only. Stored AES-256-GCM encrypted (key `PAYOUT_ENCRYPTION_KEY`; in development it falls back to a key derived from the JWT secret, in production saving is refused until the key is set); the API only returns a hint such as `UPI ab***@okaxis`. A platform admin sees the full details for one payout with "Show account" in Money, and each look is audited (`payout.account_viewed`). A vendor with money coming and no details gets a reminder (in-app + email, at most once a week).
- **Availability** (`/vendor/availability`): the vendor blocks days (reason is private, goes through the contact guard). Days are India (IST) calendar days. A vendor is **busy** on a blocked day or a day with a paid job. Busy vendors are not notified of, shown, or allowed to bid on a request for that day, are not counted by the coverage hint, and cannot be asked for a package that day. The public page shows a read-only month ("not available", never the reason): `GET /public/vendors/:slug/availability?month=YYYY-MM`.
- **Preview my page** (`/vendor/preview`) and **admin preview** (`/o/:org/marketplace/vendors/:id/preview`): the same `VendorProfileView` the public sees, available before approval. The admin vendor list shows a profile-completeness score (0 to 5).
- **Request a package**: "Request this package" on a profile opens a chat with the package, date and guests filled in (`POST /conversations/package-request`); refused if the vendor is busy that day. The vendor replies with an offer as usual.
- **Request edit and coverage**: the poster can edit title, details, guests, budget and **extend** the deadline (never shorten; at most to the event date or 30 days out). Bidders are told (`REQUEST_UPDATED`). The new-request form shows how many vendors serve the area and how many are free on the date (`GET /requirements/coverage`); the poster view shows how many vendors it reached.
- **Saved vendors** (`/vendors/saved`, heart on cards and profiles): private shortlist.
- **Reports**: anyone signed in can flag a vendor, request, review or chat they can see (`POST /reports`; reasons: off-platform dealing, fake, abusive, spam, unsafe, other). Admins work a queue in Marketplace > Reports: look at the thing (chat messages are readable only through a report, and that is audited), then resolve or dismiss, optionally hiding or blocking the vendor, hiding a review or closing a request in the same step. The reporter is told it was looked at.
- **Admin Requests tab**: list/search all requests with bid counts; close one with a reason (poster and bidders are told).
- **Booking detail and receipt** (`/bookings/:id`, `/vendor/bookings/:id`): the booking card, a timeline built from the audit log, payments (customer) or payout (vendor), and a numbered receipt (`EK-<year>-<id>`; a record of payment, not a tax invoice).
- **How it works** (`/vendors/how-it-works`): customer-facing explainer and FAQ. Slugs `join`, `saved`, `how-it-works`, `me`, `categories` are reserved.
- Test: `test/api-smoke-extras.mjs` (104 checks).

## Customer dashboard and demo data (phase 9)

- **Customer area** (`features/customer/*`, shell `CustomerLayout`, same look as the vendor dashboard: sidebar on desktop, tab bar on phones): `/home` (Overview), `/requests` (requests and quotes), `/bookings`, `/messages`, `/vendors/saved`, `/notifications`. A signed-in person with no organization, no vendor profile and no event registrations lands on `/home` after login; the header shows "My dashboard" with the unread count.
- **Overview** answers "what do I need to do?": a to-do list (pay, answer an offer, confirm finished work, compare quotes, bidding ended so choose within 3 days, review, unread chats), numbers (open requests, quotes received, upcoming bookings, unread), requests with their quotes, active bookings, recent messages, saved vendors. A brand-new customer sees a three-step "Getting started".
- **Requests and quotes**: filter by Open / Awarded / Closed; each quote card now shows the vendor's rating, review count and a profile link; a request with no vendor covering its area says so.
- **Messages**: search by name, All / Unread filter, the booking panel in a chat collapses (closed by default on phones), message box sized to the new shell.
- **Top rated** in the directory ranks by a smoothed score (average pulled towards 4.0 until a vendor has about 3 reviews), so one 5-star review does not beat a long record. Unrated vendors come last.
- **Demo data**: `npm run prisma:seed:vendors` (10 vendors: live, hidden, awaiting approval), then with the backend running `npm run prisma:seed:marketplace` (add `-- --reset` to rebuild). It goes through the real API and switches the marketplace and payments on. Everyone signs in with `EventKarwalo@123`: customers `asha@` (quotes, an unpaid booking, an offer to answer, a finished job, unread chats), `rohit@` (a dispute, requests with no bids), `neha@` (brand new), `priya@ vikas@ sana@ arjun@` (reviewers); vendors `lens@` (busiest), `groove@`, `nightowl@`, `spice@` (no payout details yet), `banyan@`, `glow@`, `petals@`, `beats@`, `pending@` (waiting for approval); all `@customers.dev` or `@vendors.dev`. The login screen has chips for Customer, New customer, Vendor and Vendor (caterer).
- Test: `test/api-smoke-demo.mjs` (32 checks) verifies each promised state through the API and passes quietly if the demo data is not loaded.

## Not built yet (the next phases)

Push notifications, export of analytics, response-time and repeat-customer figures, a real payment gateway, a tried-and-tested production email provider.
