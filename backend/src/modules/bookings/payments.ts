import crypto from 'node:crypto';
import { env } from '../../config/env';
import { HttpError } from '../../common/utils/http-error';
import { resolveFeatureFlags } from '../feature-flags/feature-flags.service';

/**
 * The only place that talks to a payment gateway. The booking flow (instalments, hold, release, refund) is gateway-neutral.
 *
 * Two kinds of provider:
 *  - "direct" (the test provider): charging is one call and the money is taken at once.
 *  - "checkout" (Razorpay): the server creates an order, the customer pays in the gateway's own window, and the payment is then
 *    confirmed by checking the gateway's signature (from the browser) and by a webhook (from the gateway). Either may arrive first.
 */
export interface PaymentProvider {
  name: string;
  /** True for providers that move no real money. The UI says so. */
  test: boolean;
  mode: 'direct' | 'checkout';
  /** direct: take the money now. */
  charge(input: { bookingId: string; installmentId: string; amount: number }): Promise<{ providerRef: string }>;
  /** checkout: open an order the customer can pay. */
  createOrder?(input: { bookingId: string; installmentId: string; amount: number; receipt: string }): Promise<{ orderId: string; publicKey: string; amountPaise: number; currency: 'INR' }>;
  /** checkout: is this payment genuine? Uses the gateway's secret, never trusts the browser. */
  verifyPayment?(input: { orderId: string; paymentId: string; signature: string }): boolean;
  /** checkout: is this webhook genuinely from the gateway? */
  verifyWebhook?(rawBody: string, signature: string): boolean;
  refund(input: { providerRef: string; amount: number }): Promise<{ providerRef: string }>;
}

const testProvider: PaymentProvider = {
  name: 'test', test: true, mode: 'direct',
  async charge({ bookingId, installmentId }) { return { providerRef: `test_pay_${bookingId}_${installmentId}_${Date.now()}` }; },
  async refund({ providerRef }) { return { providerRef: `${providerRef}_refund` }; },
};

// ------------------------------------------------------------------ Razorpay

const RZP = 'https://api.razorpay.com/v1';
const hmac = (secret: string, data: string) => crypto.createHmac('sha256', secret).update(data).digest('hex');
const safeEqual = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** A thin client over Razorpay's HTTPS API (orders and refunds). It uses fetch directly so there is nothing extra to install. */
export function razorpayProvider(keyId: string, keySecret: string, webhookSecret?: string, fetchImpl: typeof fetch = fetch): PaymentProvider {
  const auth = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
  const call = async (path: string, body: unknown) => {
    const res = await fetchImpl(`${RZP}${path}`, { method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const json = (await res.json().catch(() => ({}))) as { id?: string; error?: { description?: string } };
    if (!res.ok || !json.id) throw new HttpError(502, json.error?.description ? `The payment service said: ${json.error.description}` : 'The payment service did not respond properly. Please try again.', 'PAYMENT_FAILED');
    return json as { id: string };
  };
  return {
    name: 'razorpay', test: keyId.startsWith('rzp_test_'), mode: 'checkout',
    async charge() { throw new HttpError(500, 'This provider takes payment through its checkout window'); },
    async createOrder({ bookingId, installmentId, amount, receipt }) {
      const amountPaise = amount * 100;
      const order = await call('/orders', { amount: amountPaise, currency: 'INR', receipt: receipt.slice(0, 40), notes: { bookingId, installmentId } });
      return { orderId: order.id, publicKey: keyId, amountPaise, currency: 'INR' as const };
    },
    verifyPayment({ orderId, paymentId, signature }) { return safeEqual(hmac(keySecret, `${orderId}|${paymentId}`), signature); },
    verifyWebhook(rawBody, signature) { return Boolean(webhookSecret) && safeEqual(hmac(webhookSecret!, rawBody), signature); },
    async refund({ providerRef, amount }) {
      const r = await call(`/payments/${encodeURIComponent(providerRef)}/refund`, { amount: amount * 100 });
      return { providerRef: r.id };
    },
  };
}

export function getProvider(): PaymentProvider | null {
  const name = env.PAYMENT_PROVIDER ?? (env.NODE_ENV === 'production' ? 'none' : 'test');
  if (name === 'test') return testProvider;
  if (name === 'razorpay' && env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) return razorpayProvider(env.RAZORPAY_KEY_ID, env.RAZORPAY_KEY_SECRET, env.RAZORPAY_WEBHOOK_SECRET);
  return null;
}

/** Payments are open when an admin has switched them on AND a provider is configured. */
export async function paymentStatus() {
  const provider = getProvider();
  const flags = await resolveFeatureFlags({});
  return { open: Boolean(provider) && flags.payments_enabled, test: provider?.test ?? false, flagOn: flags.payments_enabled, providerConfigured: Boolean(provider), provider: provider?.name ?? null };
}

export async function requireProvider(): Promise<PaymentProvider> {
  const status = await paymentStatus();
  const provider = getProvider();
  if (!provider || !status.flagOn) throw new HttpError(503, 'Payments are not open yet. Please try again later.', 'PAYMENTS_UNAVAILABLE');
  return provider;
}
