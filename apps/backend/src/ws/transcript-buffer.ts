// Same shape as the POC's transcript buffer, server-side. Tracks the last
// 30 s of per-speaker text and debounces a "speaker turn ended" event off the
// final transcripts from the interviewer (tab).

import type { AudioSource } from "../stt/types.js";

const WINDOW_MS = 30_000;
const TURN_END_DEBOUNCE_MS = 700;

interface Entry {
  text: string;
  at: number;
}

export interface TranscriptBufferOptions {
  onInterviewerTurnEnd: (text: string) => void;
  now?: () => number;
  windowMs?: number;
  turnEndDebounceMs?: number;
}

export interface TranscriptBuffer {
  ingestFinal: (source: AudioSource, text: string) => void;
  recentText: (source: AudioSource) => string;
  forceFlush: () => void;
  reset: () => void;
  cancelPendingFlush: () => void;
}

export function createTranscriptBuffer(
  opts: TranscriptBufferOptions,
): TranscriptBuffer {
  const buffers: Record<AudioSource, Entry[]> = { tab: [], mic: [] };
  const now = opts.now ?? (() => Date.now());
  const windowMs = opts.windowMs ?? WINDOW_MS;
  const debounceMs = opts.turnEndDebounceMs ?? TURN_END_DEBOUNCE_MS;
  let timer: NodeJS.Timeout | undefined;

  function evict() {
    const cutoff = now() - windowMs;
    (Object.keys(buffers) as AudioSource[]).forEach((s) => {
      buffers[s] = buffers[s].filter((e) => e.at >= cutoff);
    });
  }

  function recentText(source: AudioSource): string {
    evict();
    return buffers[source].map((e) => e.text).join(" ");
  }

  return {
    ingestFinal(source, text) {
      const trimmed = text.trim();
      if (trimmed === "") return;
      buffers[source].push({ text: trimmed, at: now() });
      evict();
      if (source === "tab") {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          timer = undefined;
          opts.onInterviewerTurnEnd(recentText("tab"));
        }, debounceMs);
      }
    },
    recentText,
    forceFlush() {
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
      opts.onInterviewerTurnEnd(recentText("tab"));
    },
    reset() {
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
      buffers.tab = [];
      buffers.mic = [];
    },
    cancelPendingFlush() {
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
    },
  };
}
