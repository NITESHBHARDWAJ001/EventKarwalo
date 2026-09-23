import type { NextFunction, Request, RequestHandler, Response } from 'express';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }

  static badRequest(msg = 'Bad request') { return new HttpError(400, msg, 'BAD_REQUEST'); }
  static unauthorized(msg = 'Authentication required') { return new HttpError(401, msg, 'UNAUTHORIZED'); }
  static forbidden(msg = 'You do not have permission to do that') { return new HttpError(403, msg, 'FORBIDDEN'); }
  static notFound(msg = 'Not found') { return new HttpError(404, msg, 'NOT_FOUND'); }
  static conflict(msg = 'Conflict') { return new HttpError(409, msg, 'CONFLICT'); }
}

/** Express 5 handles rejected promises, but this keeps handler typing explicit. */
export const handler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown> | unknown): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
