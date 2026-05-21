// Deepgram nova-3 streaming client (browser WebSocket).
// One socket per audio source so transcripts are speaker-tagged at the source,
// rather than relying on Deepgram's diarizer.

import type { AudioSource, DeepgramSession, TranscriptHandler } from "./types";

interface DeepgramOptions {
  apiKey: string;
  source: AudioSource;
  onTranscript: TranscriptHandler;
  onError?: (err: Error) => void;
}

interface DeepgramAlternative {
  transcript?: string;
}

interface DeepgramChannel {
  alternatives?: DeepgramAlternative[];
}

interface DeepgramMessage {
  type?: string;
  is_final?: boolean;
  channel?: DeepgramChannel;
}

const KEEPALIVE_INTERVAL_MS = 8_000;

export function openDeepgramSession(opts: DeepgramOptions): DeepgramSession {
  const params = new URLSearchParams({
    model: "nova-3",
    language: "multi",
    smart_format: "true",
    punctuate: "true",
    interim_results: "true",
    endpointing: "300",
    encoding: "linear16",
    sample_rate: "16000",
    channels: "1",
  });
  const url = `wss://api.deepgram.com/v1/listen?${params.toString()}`;

  // Browser WebSocket can't set a custom Authorization header; Deepgram
  // accepts the API key as the WS subprotocol instead ("token, <key>").
  const ws = new WebSocket(url, ["token", opts.apiKey]);
  ws.binaryType = "arraybuffer";

  const audioBuffer: ArrayBuffer[] = [];
  let isOpen = false;
  let isClosed = false;
  let keepaliveTimer: number | undefined;

  ws.addEventListener("open", () => {
    isOpen = true;
    while (audioBuffer.length > 0) {
      const frame = audioBuffer.shift();
      if (frame) ws.send(frame);
    }
    keepaliveTimer = window.setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "KeepAlive" }));
      }
    }, KEEPALIVE_INTERVAL_MS);
  });

  ws.addEventListener("message", (ev: MessageEvent) => {
    if (typeof ev.data !== "string") return;
    let msg: DeepgramMessage;
    try {
      msg = JSON.parse(ev.data) as DeepgramMessage;
    } catch {
      return;
    }
    if (msg.type && msg.type !== "Results") return;
    const transcript = msg.channel?.alternatives?.[0]?.transcript ?? "";
    if (transcript.trim() === "") return;
    opts.onTranscript({
      source: opts.source,
      text: transcript,
      isFinal: msg.is_final === true,
    });
  });

  ws.addEventListener("error", () => {
    opts.onError?.(new Error(`Deepgram WS error on ${opts.source} stream`));
  });

  ws.addEventListener("close", (ev) => {
    isClosed = true;
    if (keepaliveTimer !== undefined) window.clearInterval(keepaliveTimer);
    if (!ev.wasClean && !isOpen) {
      opts.onError?.(
        new Error(
          `Deepgram WS closed before opening (code ${ev.code}). Check API key + nova-3 access.`,
        ),
      );
    }
  });

  return {
    sendAudio: (frame: ArrayBuffer) => {
      if (isClosed) return;
      if (!isOpen) {
        audioBuffer.push(frame);
        return;
      }
      ws.send(frame);
    },
    close: () => {
      if (isClosed) return;
      isClosed = true;
      if (keepaliveTimer !== undefined) window.clearInterval(keepaliveTimer);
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
}
