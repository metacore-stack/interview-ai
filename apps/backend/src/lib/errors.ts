// Typed HTTP error class so Fastify error handler can serialize consistently.

export class HttpError extends Error {
  readonly statusCode: number;
  readonly code: string;
  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const badRequest = (msg: string, code = "bad_request") =>
  new HttpError(400, code, msg);
export const unauthorized = (msg = "unauthorized") =>
  new HttpError(401, "unauthorized", msg);
export const forbidden = (msg = "forbidden") =>
  new HttpError(403, "forbidden", msg);
export const notFound = (msg = "not found") =>
  new HttpError(404, "not_found", msg);
export const conflict = (msg: string) => new HttpError(409, "conflict", msg);
export const tooManyRequests = (msg = "rate limit exceeded") =>
  new HttpError(429, "rate_limited", msg);
export const serviceUnavailable = (msg: string, code = "unavailable") =>
  new HttpError(503, code, msg);
