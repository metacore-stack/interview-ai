// In-process WS test using a stub SttProvider — no real Deepgram needed.
// Boots the app, opens a ws://127.0.0.1:<port>/ws/audio connection, asserts
// the handshake + a fake transcript flowing through.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { WebSocket } from "ws";
import { buildApp } from "../src/app.js";
import { signDevToken } from "../src/auth/sign.js";
import { loadEnv, type Env } from "../src/env.js";
import type {
  SttProvider,
  SttProviderOptions,
  SttSession,
} from "../src/stt/types.js";
import { encodeAudioFrame } from "../src/ws/frame.js";
import type { ServerMessage } from "../src/ws/messages.js";
import type { FastifyInstance } from "fastify";

const TEST_ENV: NodeJS.ProcessEnv = {
  NODE_ENV: "development",
  PORT: "0",
  HOST: "127.0.0.1",
  LOG_LEVEL: "silent",
  JWT_SECRET: "y".repeat(40),
  JWT_ISSUER: "ic-test",
  JWT_AUDIENCE: "ic-extension",
  OPENAI_TRIGGER_MODEL: "gpt-4o-mini",
  OPENAI_ANSWER_MODEL: "gpt-4.1",
  DEEPGRAM_API_KEY: "dummy",
  RATE_LIMIT_RPM: "60",
  WS_SESSION_LIMIT_PER_USER: "5",
  CORS_ORIGINS: "http://localhost:5173",
};

interface StubHandle {
  optionsBySource: Map<string, SttProviderOptions>;
  sessions: SttSession[];
  audioFrames: Buffer[];
}

function makeStubProvider(): { provider: SttProvider; handle: StubHandle } {
  const handle: StubHandle = {
    optionsBySource: new Map(),
    sessions: [],
    audioFrames: [],
  };
  const provider: SttProvider = {
    open(opts) {
      handle.optionsBySource.set(opts.source, opts);
      const session: SttSession = {
        sendAudio(frame) {
          if (Buffer.isBuffer(frame)) handle.audioFrames.push(frame);
          else if (frame instanceof Uint8Array)
            handle.audioFrames.push(Buffer.from(frame));
          else handle.audioFrames.push(Buffer.from(new Uint8Array(frame)));
        },
        close() {},
      };
      handle.sessions.push(session);
      return session;
    },
  };
  return { provider, handle };
}

// Queue-style WS client: attaches message listener immediately, buffers all
// messages, lets the test pull them in order. Avoids the once() race where
// the server's first message can arrive before the test code attaches a
// listener.
interface QueuedWs {
  ws: WebSocket;
  next: (timeoutMs?: number) => Promise<ServerMessage>;
  send: (data: string | Buffer) => void;
  close: () => void;
}

function openQueuedWs(url: string): Promise<QueuedWs> {
  const ws = new WebSocket(url);
  const buffered: ServerMessage[] = [];
  const waiters: Array<{
    resolve: (m: ServerMessage) => void;
    reject: (err: Error) => void;
    timer: NodeJS.Timeout;
  }> = [];

  ws.on("message", (raw, isBinary) => {
    if (isBinary) return;
    try {
      const msg = JSON.parse(raw.toString("utf8")) as ServerMessage;
      const w = waiters.shift();
      if (w) {
        clearTimeout(w.timer);
        w.resolve(msg);
      } else {
        buffered.push(msg);
      }
    } catch {
      // ignore non-JSON
    }
  });

  ws.on("close", () => {
    while (waiters.length > 0) {
      const w = waiters.shift();
      if (w) {
        clearTimeout(w.timer);
        w.reject(new Error("ws closed before message arrived"));
      }
    }
  });

  return new Promise<QueuedWs>((resolve, reject) => {
    const openTimer = setTimeout(() => {
      ws.close();
      reject(new Error("ws open timeout"));
    }, 3000);
    ws.once("open", () => {
      clearTimeout(openTimer);
      resolve({
        ws,
        next(timeoutMs = 3000) {
          return new Promise<ServerMessage>((res, rej) => {
            const queued = buffered.shift();
            if (queued) {
              res(queued);
              return;
            }
            const timer = setTimeout(() => {
              const idx = waiters.findIndex((w) => w.timer === timer);
              if (idx >= 0) waiters.splice(idx, 1);
              rej(new Error("next() timed out"));
            }, timeoutMs);
            waiters.push({ resolve: res, reject: rej, timer });
          });
        },
        send(data) {
          ws.send(data);
        },
        close() {
          ws.close();
        },
      });
    });
    ws.once("error", (err) => {
      clearTimeout(openTimer);
      reject(err);
    });
    // Server may close before "open" if it rejects the connection — but the
    // open event still fires first for any 101 handshake. The "rejected"
    // scenarios are exercised separately via collectAllUntilClose.
  });
}

// Used for tests that expect the server to close the connection during the
// upgrade — collects every message and resolves on close.
function collectAllUntilClose(url: string): Promise<ServerMessage[]> {
  const ws = new WebSocket(url);
  const messages: ServerMessage[] = [];
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.close();
      resolve(messages);
    }, 1500);
    ws.on("message", (raw, isBinary) => {
      if (isBinary) return;
      try {
        messages.push(JSON.parse(raw.toString("utf8")) as ServerMessage);
      } catch {
        // ignore
      }
    });
    ws.on("close", () => {
      clearTimeout(timer);
      resolve(messages);
    });
    ws.on("error", (err) => {
      clearTimeout(timer);
      // Some setups raise an "error" event on rejected upgrade — fall back
      // to whatever we managed to receive.
      if (messages.length > 0) resolve(messages);
      else reject(err);
    });
  });
}

let app: FastifyInstance;
let env: Env;
let url: string;
let stub: ReturnType<typeof makeStubProvider>;

beforeAll(async () => {
  stub = makeStubProvider();
  const built = await buildApp({
    env: loadEnv(TEST_ENV),
    sttProvider: stub.provider,
  });
  app = built.app;
  env = built.env;
  await app.listen({ port: 0, host: "127.0.0.1" });
  const addr = app.server.address() as AddressInfo;
  url = `ws://127.0.0.1:${addr.port}/ws/audio`;
});

afterAll(async () => {
  await app.close();
});

async function signSub(subject: string): Promise<string> {
  return signDevToken({
    secret: env.JWT_SECRET,
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
    subject,
  });
}

describe("WS gateway", () => {
  it("rejects connection with no token", async () => {
    const msgs = await collectAllUntilClose(url);
    const err = msgs.find((m) => m.type === "error");
    expect(err).toBeDefined();
    if (err && err.type === "error") expect(err.code).toBe("missing_token");
  });

  it("rejects connection with bad token", async () => {
    const msgs = await collectAllUntilClose(`${url}?token=not-a-jwt`);
    const err = msgs.find((m) => m.type === "error");
    expect(err).toBeDefined();
    if (err && err.type === "error") expect(err.code).toBe("bad_token");
  });

  it("accepts a valid token, opens 2 STT sessions, and forwards audio", async () => {
    const token = await signSub("55555555-5555-5555-5555-555555555555");
    const client = await openQueuedWs(`${url}?token=${token}`);

    const ready = await client.next();
    expect(ready.type).toBe("ready");

    client.send(encodeAudioFrame("tab", Buffer.from([1, 0, 2, 0])));
    client.send(encodeAudioFrame("mic", Buffer.from([3, 0, 4, 0])));

    // Give the server a tick to register the STT sessions.
    await new Promise((r) => setTimeout(r, 50));
    const tabStt = stub.handle.optionsBySource.get("tab");
    expect(tabStt).toBeDefined();
    tabStt?.onTranscript({ source: "tab", text: "hello world", isFinal: true });

    const transcript = await client.next();
    expect(transcript.type).toBe("transcript");
    if (transcript.type === "transcript") {
      expect(transcript.source).toBe("tab");
      expect(transcript.text).toBe("hello world");
      expect(transcript.is_final).toBe(true);
    }
    expect(stub.handle.audioFrames.length).toBeGreaterThanOrEqual(2);
    client.close();
  });

  it("rejects malformed binary frames with bad_frame error", async () => {
    const token = await signSub("66666666-6666-6666-6666-666666666666");
    const client = await openQueuedWs(`${url}?token=${token}`);
    await client.next(); // ready

    client.send(Buffer.from([0xff, 0x00, 0x00]));
    const err = await client.next();
    expect(err.type).toBe("error");
    if (err.type === "error") expect(err.code).toBe("bad_frame");
    client.close();
  });

  it("ping returns pong", async () => {
    const token = await signSub("77777777-7777-7777-7777-777777777777");
    const client = await openQueuedWs(`${url}?token=${token}`);
    await client.next(); // ready

    client.send(JSON.stringify({ type: "ping" }));
    const pong = await client.next();
    expect(pong.type).toBe("pong");
    client.close();
  });
});
