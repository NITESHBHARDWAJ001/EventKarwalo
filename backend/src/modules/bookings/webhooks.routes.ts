import express, { Router } from 'express';
import { handler } from '../../common/utils/http-error';
import { handleGatewayWebhook } from './bookings.service';

/**
 * Mounted at /api/v1/webhooks, before the JSON parser. The gateway tells us a payment was captured or failed; the body is trusted only
 * once its signature matches. Answering 200 for anything verified (even an event we ignore) stops the gateway retrying it.
 */
export const webhooksRouter = Router();

webhooksRouter.post('/razorpay', express.raw({ type: '*/*', limit: '1mb' }), handler(async (req, res) => {
  const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
  const signature = String(req.headers['x-razorpay-signature'] ?? '');
  res.json({ ok: true, ...(await handleGatewayWebhook(raw, signature)) });
}));
