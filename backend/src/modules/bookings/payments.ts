import { env } from '../../config/env';
import { HttpError } from '../../common/utils/http-error';
import { resolveFeatureFlags } from '../feature-flags/feature-flags.service';

/**
 * The only place that talks to a payment gateway. The booking flow (hold, release, refund) is gateway-neutral:
 * to go live, add a provider here (e.g. Razorpay Route: create an order, confirm by webhook) and set PAYMENT_PROVIDER.
 */
export interface PaymentProvider {
  name: string;
  /** True for providers that move no real money. The UI says so. */
  test: boolean;
  charge(input: { bookingId: string; amount: number }): Promise<{ providerRef: string }>;
  refund(input: { providerRef: string; amount: number }): Promise<{ providerRef: string }>;
}

const testProvider: PaymentProvider = {
  name: 'test', test: true,
  async charge({ bookingId }) { return { providerRef: `test_pay_${bookingId}_${Date.now()}` }; },
  async refund({ providerRef }) { return { providerRef: `${providerRef}_refund` }; },
};

export function getProvider(): PaymentProvider | null {
  const name = env.PAYMENT_PROVIDER ?? (env.NODE_ENV === 'production' ? 'none' : 'test');
  return name === 'test' ? testProvider : null;
}

/** Payments are open when an admin has switched them on AND a provider is configured. */
export async function paymentStatus() {
  const provider = getProvider();
  const flags = await resolveFeatureFlags({});
  return { open: Boolean(provider) && flags.payments_enabled, test: provider?.test ?? false, flagOn: flags.payments_enabled, providerConfigured: Boolean(provider) };
}

export async function requireProvider(): Promise<PaymentProvider> {
  const status = await paymentStatus();
  const provider = getProvider();
  if (!provider || !status.flagOn) throw new HttpError(503, 'Payments are not open yet. Please try again later.', 'PAYMENTS_UNAVAILABLE');
  return provider;
}
