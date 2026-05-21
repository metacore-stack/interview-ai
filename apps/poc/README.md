# Phase 1 POC — Validation Spike

One Vite page that captures **mic + a screen-shared tab's audio**, streams both
through **Deepgram nova-3**, classifies interviewer turns with `gpt-4o-mini`,
and streams the answer from `gpt-4.1` into the right pane.

This is the cheapest possible end-to-end test of the whole pipeline. If
latency, accuracy, and answer quality aren't good enough here, no extension
polish will fix them later.

## Run it

```powershell
# from repo root
pnpm install
cd apps\poc
copy .env.example .env.local
notepad .env.local   # paste your Deepgram + OpenAI keys
cd ..\..
pnpm dev:poc
```

Open the printed `http://localhost:5173/`. Use **Chrome** (not Firefox — its
`getDisplayMedia` doesn't support tab audio on most platforms).

### Flow

1. Click **Start session**.
2. Chrome prompts: pick a tab (e.g. a YouTube interview clip) and **tick "Share
   tab audio"**. If you uncheck it, the POC errors out.
3. Grant mic permission.
4. Play the video — interviewer transcript appears in the left pane. Talk into
   your mic — your transcript appears in the middle pane.
5. When the interviewer finishes a question, the trigger fires and `gpt-4.1`
   streams an answer in the right pane.
6. **Manual trigger** forces an answer on whatever's in the interviewer buffer
   right now — useful for testing.

## What's tested automatically

| Check | How |
|---|---|
| TypeScript strict | `pnpm typecheck` |
| Vite production build | `pnpm build` |

## What needs manual verification (cannot be automated here)

- Browser mic permission flow.
- `getDisplayMedia` tab-audio capture (requires real Chrome user interaction).
- Deepgram WebSocket actually accepting your API key.
- OpenAI token streaming end-to-end.
- Audio latency in practice (target: < 2.5 s spoken-question → first answer
  token).

## Cost guardrails

The POC uses your live keys. Conservative usage per hour of dev testing:

- Deepgram nova-3 streaming, 2 sockets: ~$0.52
- OpenAI `gpt-4o-mini` trigger (~50 calls): ~$0.01
- OpenAI `gpt-4.1` answers (~20 answers × ~500 tokens): ~$0.10

So ~**$0.65 per hour of active testing**. Set a $20 spending cap on both
provider dashboards before you start.

## Known limitations of the POC (intentional)

- API keys are in the browser. Real extension proxies through backend.
- No auth, no billing, no persistence.
- No screenshot / vision flow.
- No code-editor detection.
- No resume personalization.
- Trigger logic is a single classifier call — Phase 4 adds a smarter pipeline.

All of these are explicitly **Phase 2+** scope.
