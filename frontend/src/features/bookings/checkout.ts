import type { CheckoutOrder } from './bookings.api';

/*
 * Opens the payment gateway's own window (Razorpay Checkout) for an order the server created. The customer pays inside the gateway,
 * so card and UPI details never touch Event Karwalo. When they finish, the gateway hands back a signed receipt which the caller
 * sends to the server to confirm.
 */

interface RazorpayResponse { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }
interface RazorpayOptions {
  key: string; amount: number; currency: string; order_id: string; name: string; description: string;
  theme?: { color: string }; prefill?: { name?: string; email?: string };
  handler: (r: RazorpayResponse) => void; modal: { ondismiss: () => void };
}
declare global { interface Window { Razorpay?: new (o: RazorpayOptions) => { open: () => void; on: (e: string, cb: (r: { error?: { description?: string } }) => void) => void } } }

const SRC = 'https://checkout.razorpay.com/v1/checkout.js';
let loading: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SRC; s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { loading = null; s.remove(); reject(new Error('We could not reach the payment window. Check your internet connection and try again.')); };
    document.head.appendChild(s);
  });
  return loading;
}

export type CheckoutOutcome = { status: 'paid'; orderId: string; paymentId: string; signature: string } | { status: 'dismissed' } | { status: 'failed'; message: string };

export async function openCheckout(order: CheckoutOrder, customer: { name?: string; email?: string }): Promise<CheckoutOutcome> {
  await loadScript();
  const Razorpay = window.Razorpay;
  if (!Razorpay) throw new Error('The payment window did not load. Please try again.');
  return new Promise<CheckoutOutcome>((resolve) => {
    const rz = new Razorpay({
      key: order.publicKey, amount: order.amountPaise, currency: order.currency, order_id: order.orderId, name: 'Event Karwalo', description: order.description,
      theme: { color: '#4f46e5' }, prefill: customer,
      handler: (r) => resolve({ status: 'paid', orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature }),
      modal: { ondismiss: () => resolve({ status: 'dismissed' }) },
    });
    rz.on('payment.failed', (r) => resolve({ status: 'failed', message: r.error?.description ?? 'The payment did not go through.' }));
    rz.open();
  });
}
