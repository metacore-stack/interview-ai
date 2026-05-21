# backend (Phase 2)

Fastify + TypeScript service. Auth, REST, WebSocket gateway, Deepgram proxy,
OpenAI streaming. Postgres schema via Drizzle (connection optional in dev).

## Layout

```
src/
├── env.ts                       zod-validated env
├── server.ts                    entry, listen, graceful shutdown
├── app.ts                       Fastify factory + plugin registration
├── auth/
│   ├── jwt.ts                   HS256 verify (same alg Supabase uses)
│   ├── sign.ts                  dev-only token signer
│   └── middleware.ts            Fastify preHandler
├── db/
│   ├── schema.ts                Drizzle Postgres schema
│   └── client.ts                lazy connection (no DB → 503 cleanly)
├── lib/
│   ├── logger.ts                pino, redacted secrets
│   ├── errors.ts                typed HttpError
│   └── rate-limit.ts            in-memory sliding window
├── routes/
│   ├── health.ts                GET /health
│   ├── me.ts                    GET /api/me (auth required)
│   ├── interviews.ts            CRUD start/finish/list
│   └── dev.ts                   POST /dev/token (NODE_ENV=development only)
├── stt/
│   ├── types.ts                 STT provider interface
│   └── deepgram.ts              nova-3 streaming client
├── ai/
│   ├── openai.ts                fetch wrapper, SSE consumer
│   ├── trigger.ts               "is this a question?" classifier
│   └── answer.ts                streaming answer
└── ws/
    ├── frame.ts                 binary frame protocol [tag|PCM]
    ├── messages.ts              JSON envelopes (server ↔ client)
    ├── transcript-buffer.ts     rolling 30s window + turn-end debounce
    ├── session.ts               per-connection orchestrator
    └── gateway.ts               /ws/audio handler

test/
├── env.test.ts
├── jwt.test.ts
├── rate-limit.test.ts
├── frame.test.ts
├── transcript-buffer.test.ts
├── http.test.ts                 boots app, exercises REST via fastify.inject
└── ws-session.test.ts           boots app, opens WS, asserts handshake + frame
```

## Run

```powershell
copy .env.example .env
notepad .env                # set JWT_SECRET at minimum
pnpm dev                    # tsx watch — restarts on save
```

Then hit it:

```powershell
# Health
curl http://127.0.0.1:3000/health

# Mint a dev token (NODE_ENV=development only)
$tok = (Invoke-RestMethod -Method POST -Uri http://127.0.0.1:3000/dev/token `
  -ContentType "application/json" `
  -Body (@{ sub = "11111111-1111-1111-1111-111111111111" } | ConvertTo-Json)).token

# Use it
curl -H "Authorization: Bearer $tok" http://127.0.0.1:3000/api/me
```

## What's tested automatically

| Suite | Coverage |
|---|---|
| `env.test.ts` | env parsing, defaults, coercion, validation errors |
| `jwt.test.ts` | sign/verify round trip, wrong secret, wrong aud, expired |
| `rate-limit.test.ts` | window, eviction, isolation, reset, remaining |
| `frame.test.ts` | binary frame parse/encode + error paths |
| `transcript-buffer.test.ts` | eviction, debounce, force flush, reset |
| `http.test.ts` | all REST routes including 401, 503, dev/token round trip |
| `ws-session.test.ts` | WS handshake, token validation, binary frame routing via stub STT, ping/pong, bad-frame error |

Run all: `pnpm test`.

## What needs manual verification

- Deepgram nova-3 socket against a real API key (the stub provider tests cover orchestration).
- OpenAI streaming end-to-end (the test suite does not call the real API).
- Postgres CRUD path — set `DATABASE_URL` to a Neon dev branch and re-run `http.test.ts`.

## Deploy notes (Phase 5+)

- Railway: `railway up` from this folder. Set env vars in dashboard.
- Production `JWT_SECRET` = your Supabase project's JWT secret (Settings → API → JWT Secret). Same HS256, no code change needed.
- Drizzle migrations: `pnpm drizzle-kit generate` then run them on deploy.
