import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  JWT_ACCESS_SECRET: z.string().min(32),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().default(30),
  QR_TOKEN_SECRET: z.string().min(32).optional(),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  /** 'test' charges nothing and marks bookings paid (development only); 'none' means payments are unavailable. Defaults to test in development, none in production. A real gateway adds its own value. */
  /** 'log' prints emails to the server console (development), 'resend' sends through Resend (needs RESEND_API_KEY and EMAIL_FROM), 'none' sends nothing. Defaults to log in development, none in production. */
  EMAIL_PROVIDER: z.enum(['log', 'resend', 'none']).optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  /** Public address of the web app, used for links in emails. Defaults to the first CORS origin. */
  APP_URL: z.string().url().optional(),
  /** Encrypts vendors' payout account details at rest. Set a long random value in production; without it a key derived from JWT_ACCESS_SECRET is used. */
  PAYOUT_ENCRYPTION_KEY: z.string().min(32).optional(),
  PAYMENT_PROVIDER: z.enum(['test', 'razorpay', 'none']).optional(),
  /** Razorpay keys (use the rzp_test_ pair until you are live). The webhook secret is the one you set on the webhook in the Razorpay dashboard. */
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:\n', z.prettifyError(parsed.error));
  process.exit(1);
}

export const env = parsed.data;
