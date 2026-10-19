# Payments: trying them, and going live

How customers pay for a booking, and how to try it with Razorpay **without any real money**. For the rules (phases, refunds) see `ARCHITECTURE.md` section 12.

## The three modes

| `PAYMENT_PROVIDER` | What happens | Use it for |
| --- | --- | --- |
| `test` (default in development) | The booking is marked paid at once. No gateway, no money, the screen says "Test mode" | Everyday development and the smoke tests |
| `razorpay` with `rzp_test_...` keys | The real Razorpay payment window opens, with Razorpay's **test** money | Seeing the real flow, webhook included, before launch |
| `razorpay` with `rzp_live_...` keys | Real money | Launch (see the checklist at the end) |
| `none` (default in production) | Payments answer "not open yet" | A deployment that is not ready to take money |

Payments also need the admin switch: Marketplace > Money > "Payments are open".

## Your keys, and where they go

You need three values. They go **only** in `backend/.env` on the machine or server that runs the backend:

```
PAYMENT_PROVIDER=razorpay
RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxxxx
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...
```

- The **key id** is the public half. It is sent to the browser to open the payment window.
- The **key secret** and the **webhook secret** are passwords. Never paste them into a chat, a ticket, the frontend, or git. Anyone with the secret can create refunds and orders in your account. If one leaks, regenerate it in the Razorpay dashboard.
- Restart the backend after editing `.env`.
- Start with **test** keys. Live keys are a separate pair and are only given after Razorpay has verified your business.

## Try it with test money

1. Create a Razorpay account and stay in **Test mode** (a switch in the dashboard). Test mode needs no card, no bank account and no business papers.
2. Generate a **test key** in the dashboard's API keys page. Put the key id and secret in `backend/.env`.
3. Create a **webhook** in the dashboard (Webhooks page) so Razorpay can tell the backend a payment happened even if the customer closes the tab:
   - Razorpay cannot reach `localhost`. Run a tunnel such as ngrok: `ngrok http 4000`, and copy the `https://...` address it prints.
   - Webhook URL: `https://<your-tunnel-address>/api/v1/webhooks/razorpay`
   - Events: `payment.captured`, `payment.failed` (`order.paid` is also understood).
   - Secret: type any long random string and put the same string in `RAZORPAY_WEBHOOK_SECRET`.
4. Start the backend and the frontend, open Marketplace > Money, and check that it says payments are open in **Test mode**.
5. As a customer, accept a quotation, then **Pay advance**. Razorpay's window opens. Razorpay documents test payment details on its "test payments" page (for example a test UPI id that succeeds and one that fails, and a test card number). Use those; check that page for the current values because they change.
6. Back on the booking you should see the advance paid, the status **Confirmed**, and the next payment waiting. The vendor gets a notification.

Even without the webhook the payment is confirmed when the browser returns, because the browser sends Razorpay's signed receipt to `POST /bookings/:id/pay/verify`. The webhook is the safety net for a closed tab or a lost connection. If both arrive, only one counts; extra money is refunded straight away and audited.

## What the backend checks

- The browser's receipt is accepted only if its signature matches `order_id|payment_id` signed with the key secret.
- A webhook is accepted only if its signature matches the **exact bytes** received, signed with the webhook secret. That is why the route is mounted before the JSON parser.
- Each phase can be paid once; payments must be made in order; the amount comes from the booking, never from the browser.
- Refunds go through Razorpay's refund API for the original payment. A part refund is recorded as "partially refunded".

## If something looks stuck

| Symptom | Likely cause |
| --- | --- |
| "Payments are not open yet" | The admin switch is off, or `PAYMENT_PROVIDER` / the keys are missing or the backend was not restarted |
| The window does not open | The browser cannot reach `checkout.razorpay.com` (offline, blocker, or a strict content policy) |
| Paid in the window but the booking is not updated | The receipt call failed and the webhook is not reaching you (tunnel not running, wrong URL, wrong webhook secret). Check the webhook's delivery log in the dashboard and the backend log |
| Razorpay shows the payment as "authorized" and not "captured" | Automatic capture is off in your Razorpay settings. Turn it on, or authorised payments are returned to the customer after a few days |
| Webhook answers 401 | The webhook secret in `.env` differs from the one in the dashboard |

## Before real money

The Razorpay provider is covered by unit tests against a stubbed gateway and has not yet been run against Razorpay's live service by this project. Before launch:

1. Run the whole flow in test mode with real test keys and a public webhook address, including a cancellation with a refund.
2. Complete Razorpay's business verification for **live** keys. Expect to provide business or personal PAN, a bank account and proof of the business; ask Razorpay what your kind of business needs.
3. Ask a lawyer and an accountant about holding customers' money until a job is done, the refund terms, GST on the platform's commission and on the vendors' services, and tax invoices. This project issues a payment receipt, not a tax invoice.
4. Decide how vendors are paid. Today an admin sends each payout by hand and records the bank reference. Razorpay's marketplace product (Route) can split and pay vendors automatically; it needs its own onboarding and would be a further provider feature.
5. Set `PAYOUT_ENCRYPTION_KEY` (a long random value, kept safe: if it is lost, saved payout and KYC details cannot be read) and `NODE_ENV=production`.
