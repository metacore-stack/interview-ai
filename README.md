# interview-copilot

Real-time meeting copilot — monorepo.

## Layout

```
apps/
  poc/         Phase 1: validation spike (Vite + TS, runs in browser)
  extension/   Phase 3+: Chrome MV3 extension (placeholder)
  backend/     Phase 2+: Fastify + WS gateway (placeholder)
  landing/     Phase 8+: marketing site (placeholder)
packages/
  shared/      Shared TS types (placeholder)
```

## Requirements

- Node >= 20
- pnpm 10.x
- A Deepgram API key (nova-3 streaming access)
- An OpenAI API key

## Quick start (Phase 1 POC)

```powershell
pnpm install
cd apps/poc
copy .env.example .env.local
# edit .env.local — paste your DEEPGRAM and OPENAI keys
cd ..\..
pnpm dev:poc
```

Open the printed `http://localhost:5173` URL. Click **Start session**, grant mic
permission, share a browser tab that's playing audio (e.g. a YouTube interview),
then watch both transcripts populate side-by-side. When the "interviewer" stream
asks a question, GPT streams an answer in the right pane.

## Status

- Phase 0 + Phase 1 scaffolded. Compiles, type-checks, builds.
- Runtime behavior must be verified manually in Chrome with real API keys.
- See `apps/poc/README.md` for what is and isn't tested.
