import type { ErrorRequestHandler } from 'express';
import { z } from 'zod';
import { HttpError } from '../utils/http-error';
import { env } from '../../config/env';

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid input', details: z.flattenError(err).fieldErrors },
    });
    return;
  }
  console.error(err);
  res.status(500).json({
    error: { code: 'INTERNAL', message: env.NODE_ENV === 'production' ? 'Something went wrong' : String(err?.message ?? err) },
  });
};
