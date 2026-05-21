// Boots the Fastify app in-process and exercises REST routes via inject.
// No real DB / Deepgram / OpenAI — DB-backed routes are expected to 503.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { signDevToken } from "../src/auth/sign.js";
import { loadEnv, type Env } from "../src/env.js";
import type { FastifyInstance } from "fastify";

const TEST_ENV: NodeJS.ProcessEnv = {
  NODE_ENV: "development",
  PORT: "0",
  HOST: "127.0.0.1",
  LOG_LEVEL: "silent",
  JWT_SECRET: "x".repeat(40),
  JWT_ISSUER: "ic-test",
  JWT_AUDIENCE: "ic-extension",
  OPENAI_TRIGGER_MODEL: "gpt-4o-mini",
  OPENAI_ANSWER_MODEL: "gpt-4.1",
  RATE_LIMIT_RPM: "60",
  WS_SESSION_LIMIT_PER_USER: "2",
  CORS_ORIGINS: "http://localhost:5173",
};

let app: FastifyInstance;
let env: Env;

beforeAll(async () => {
  const built = await buildApp({ env: loadEnv(TEST_ENV) });
  app = built.app;
  env = built.env;
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

describe("REST", () => {
  it("GET /health returns ok + db status", async () => {
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.ok).toBe(true);
    expect(body.db).toBe("disabled");
    expect(typeof body.version).toBe("string");
  });

  it("GET /api/me without auth → 401", async () => {
    const res = await app.inject({ method: "GET", url: "/api/me" });
    expect(res.statusCode).toBe(401);
    expect(res.json().error).toBe("unauthorized");
  });

  it("GET /api/me with bad token → 401", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/me",
      headers: { authorization: "Bearer not-a-real-jwt" },
    });
    expect(res.statusCode).toBe(401);
  });

  it("GET /api/me with valid token → 200 + claims", async () => {
    const token = await signDevToken({
      secret: env.JWT_SECRET,
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
      subject: "22222222-2222-2222-2222-222222222222",
      email: "user@example.com",
    });
    const res = await app.inject({
      method: "GET",
      url: "/api/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.sub).toBe("22222222-2222-2222-2222-222222222222");
    expect(body.email).toBe("user@example.com");
  });

  it("GET /api/interviews without DB → 503", async () => {
    const token = await signDevToken({
      secret: env.JWT_SECRET,
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
      subject: "33333333-3333-3333-3333-333333333333",
    });
    const res = await app.inject({
      method: "GET",
      url: "/api/interviews",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(503);
    expect(res.json().error).toBe("db_disabled");
  });

  it("POST /dev/token mints a usable token", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/dev/token",
      payload: { sub: "44444444-4444-4444-4444-444444444444" },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(typeof body.token).toBe("string");
    expect(body.expires_in).toBe(3600);
    const me = await app.inject({
      method: "GET",
      url: "/api/me",
      headers: { authorization: `Bearer ${body.token}` },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().sub).toBe("44444444-4444-4444-4444-444444444444");
  });

  it("POST /dev/token rejects bad input", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/dev/token",
      payload: { sub: "not-a-uuid" },
    });
    expect(res.statusCode).toBe(400);
  });
});
