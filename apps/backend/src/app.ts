// App factory — returns a configured Fastify instance without listening yet.
// Splitting this from server.ts lets tests boot the app in-process and inject
// via injectHttp.

import cors from "@fastify/cors";
import sensible from "@fastify/sensible";
import websocket from "@fastify/websocket";
import Fastify, { type FastifyInstance } from "fastify";
import { createJwtVerifier } from "./auth/jwt.js";
import { createDb, type DbHandle } from "./db/client.js";
import { loadEnv, type Env } from "./env.js";
import { HttpError } from "./lib/errors.js";
import { loggerConfig } from "./lib/logger.js";
import { createRateLimiter } from "./lib/rate-limit.js";
import { devRoutes } from "./routes/dev.js";
import { healthRoutes } from "./routes/health.js";
import { interviewRoutes } from "./routes/interviews.js";
import { meRoutes } from "./routes/me.js";
import { deepgramProvider } from "./stt/deepgram.js";
import type { SttProvider } from "./stt/types.js";
import { registerWsGateway } from "./ws/gateway.js";

export interface BuildOptions {
  env?: Env;
  sttProvider?: SttProvider;
}

export interface BuiltApp {
  app: FastifyInstance;
  env: Env;
  dbHandle: DbHandle;
}

const VERSION = "0.0.1";

export async function buildApp(options: BuildOptions = {}): Promise<BuiltApp> {
  const env = options.env ?? loadEnv();

  const app = Fastify({
    logger: loggerConfig(env),
    disableRequestLogging: env.NODE_ENV === "production",
    trustProxy: true,
    bodyLimit: 1_048_576,
  });

  await app.register(sensible);
  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (env.CORS_ORIGINS_LIST.includes(origin)) return cb(null, true);
      if (origin.startsWith("chrome-extension://")) return cb(null, true);
      cb(new Error(`origin not allowed: ${origin}`), false);
    },
    credentials: true,
  });
  await app.register(websocket, {
    options: { maxPayload: 1_048_576 },
  });

  const verifier = createJwtVerifier({
    secret: env.JWT_SECRET,
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
  });

  const dbHandle = createDb(env);
  const sttProvider = options.sttProvider ?? deepgramProvider;
  const sessionLimiter = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    maxHits: env.WS_SESSION_LIMIT_PER_USER,
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) {
      reply.status(err.statusCode).send({ error: err.code, message: err.message });
      return;
    }
    req.log.error({ err }, "unhandled error");
    reply
      .status(err.statusCode ?? 500)
      .send({ error: "internal_error", message: err.message });
  });

  await app.register(async (instance) => {
    await healthRoutes(instance, { dbEnabled: dbHandle.enabled, version: VERSION });
    await meRoutes(instance, { verifier });
    await interviewRoutes(instance, { verifier, dbHandle });
    if (env.NODE_ENV === "development") {
      await devRoutes(instance, { env });
    }
    await registerWsGateway(instance, {
      env,
      verifier,
      sttProvider,
      sessionLimiter,
    });
  });

  app.addHook("onClose", async () => {
    await dbHandle.close();
  });

  return { app, env, dbHandle };
}
