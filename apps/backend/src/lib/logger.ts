import type { FastifyServerOptions } from "fastify";
import type { Env } from "../env.js";

// Returns a Fastify-compatible logger config. Pretty-printing in dev only;
// production emits structured NDJSON for log aggregators.
export function loggerConfig(env: Env): FastifyServerOptions["logger"] {
  const base = {
    level: env.LOG_LEVEL,
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        "*.api_key",
        "*.apiKey",
        "*.token",
      ],
      remove: false,
      censor: "[REDACTED]",
    },
  };
  if (env.NODE_ENV === "development") {
    return {
      ...base,
      transport: {
        target: "pino-pretty",
        options: { colorize: true, translateTime: "HH:MM:ss.l" },
      },
    };
  }
  return base;
}
