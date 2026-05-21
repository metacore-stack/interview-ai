// Server-side Deepgram nova-3 client over a Node WebSocket. Identical message
// schema to the browser-side POC — narrowing one provider here lets us swap
// AssemblyAI in later behind the SttProvider interface.

import { WebSocket } from "ws";
import type {
  SttProvider,
  SttProviderOptions,
  SttSession,
} from "./types.js";

const KEEPALIVE_MS = 8_000;

interface DeepgramMessage {
  type?: string;
  is_final?: boolean;
  channel?: {
    alternatives?: Array<{ transcript?: string }>;
  };
}

export const deepgramProvider: SttProvider = {
  open(opts: SttProviderOptions): SttSession {
    const params = new URLSearchParams({
      model: "nova-3",
      language: opts.language ?? "multi",
      smart_format: "true",
      punctuate: "true",
      interim_results: "true",
      endpointing: "300",
      encoding: "linear16",
      sample_rate: "16000",
      channels: "1",
    });
    const url = `wss://api.deepgram.com/v1/listen?${params.toString()}`;

    const ws = new WebSocket(url, {
      headers: { Authorization: `Token ${opts.apiKey}` },
    });

    const pending: Buffer[] = [];
    let isOpen = false;
    let isClosed = false;
    let keepalive: NodeJS.Timeout | undefined;

    ws.on("open", () => {
      isOpen = true;
      while (pending.length > 0) {
        const frame = pending.shift();
        if (frame) ws.send(frame);
      }
      keepalive = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "KeepAlive" }));
        }
      }, KEEPALIVE_MS);
    });

    ws.on("message", (raw, isBinary) => {
      if (isBinary) return;
      let msg: DeepgramMessage;
      try {
        msg = JSON.parse(raw.toString("utf8")) as DeepgramMessage;
      } catch {
        return;
      }
      if (msg.type && msg.type !== "Results") return;
      const text = msg.channel?.alternatives?.[0]?.transcript ?? "";
      if (text.trim() === "") return;
      opts.onTranscript({
        source: opts.source,
        text,
        isFinal: msg.is_final === true,
      });
    });

    ws.on("error", (err) => {
      opts.onError?.(err);
    });

    ws.on("close", () => {
      isClosed = true;
      if (keepalive) clearInterval(keepalive);
      opts.onClose?.();
    });

    return {
      sendAudio(frame) {
        if (isClosed) return;
        const buf = toBuffer(frame);
        if (!isOpen) {
          pending.push(buf);
          return;
        }
        ws.send(buf);
      },
      close() {
        if (isClosed) return;
        isClosed = true;
        if (keepalive) clearInterval(keepalive);
        try {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "CloseStream" }));
          }
        } catch {
          // ignore
        }
        ws.close(1000, "client closed");
      },
    };
  },
};

function toBuffer(frame: Buffer | ArrayBuffer | Uint8Array): Buffer {
  if (Buffer.isBuffer(frame)) return frame;
  if (frame instanceof Uint8Array) return Buffer.from(frame);
  return Buffer.from(new Uint8Array(frame));
}
