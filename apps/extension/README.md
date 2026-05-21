# extension — placeholder (Phase 3+)

The Chrome MV3 extension lives here once Phase 1 (POC) validates the
architecture. Scope locked in the roadmap:

- Vite + `@crxjs/vite-plugin`, React 18, Tailwind, Zustand
- MV3 manifest with narrow `host_permissions` (Zoom / Meet / Teams / Webex)
- Background SW, offscreen doc, AudioWorklet, side panel
- Talks only to the backend — never directly to Deepgram or OpenAI

Do not create files here until Phase 1 ships and the gate passes.
