import { describe, expect, it, vi } from "vitest";
import { createTranscriptBuffer } from "../src/ws/transcript-buffer.js";

function deferredNow() {
  let t = 0;
  return {
    now: () => t,
    advance(ms: number) {
      t += ms;
    },
  };
}

describe("transcript buffer", () => {
  it("evicts entries older than the window", () => {
    const clock = deferredNow();
    const buf = createTranscriptBuffer({
      onInterviewerTurnEnd: () => {},
      now: clock.now,
      windowMs: 1000,
      turnEndDebounceMs: 100,
    });
    buf.ingestFinal("mic", "first");
    clock.advance(500);
    buf.ingestFinal("mic", "second");
    clock.advance(600); // first is now stale
    expect(buf.recentText("mic")).toBe("second");
  });

  it("fires onInterviewerTurnEnd after debounce", () => {
    vi.useFakeTimers();
    try {
      const seen: string[] = [];
      const buf = createTranscriptBuffer({
        onInterviewerTurnEnd: (text) => seen.push(text),
        turnEndDebounceMs: 200,
      });
      buf.ingestFinal("tab", "hello");
      buf.ingestFinal("tab", "world");
      expect(seen).toEqual([]);
      vi.advanceTimersByTime(199);
      expect(seen).toEqual([]);
      vi.advanceTimersByTime(2);
      expect(seen).toEqual(["hello world"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("mic ingestion does not fire turn end", () => {
    vi.useFakeTimers();
    try {
      const seen: string[] = [];
      const buf = createTranscriptBuffer({
        onInterviewerTurnEnd: (text) => seen.push(text),
        turnEndDebounceMs: 50,
      });
      buf.ingestFinal("mic", "I am the candidate");
      vi.advanceTimersByTime(1000);
      expect(seen).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("forceFlush emits immediately and cancels pending timer", () => {
    vi.useFakeTimers();
    try {
      const seen: string[] = [];
      const buf = createTranscriptBuffer({
        onInterviewerTurnEnd: (text) => seen.push(text),
        turnEndDebounceMs: 500,
      });
      buf.ingestFinal("tab", "x");
      buf.forceFlush();
      expect(seen).toEqual(["x"]);
      vi.advanceTimersByTime(1000);
      expect(seen).toEqual(["x"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reset clears state and timer", () => {
    vi.useFakeTimers();
    try {
      const seen: string[] = [];
      const buf = createTranscriptBuffer({
        onInterviewerTurnEnd: (text) => seen.push(text),
        turnEndDebounceMs: 100,
      });
      buf.ingestFinal("tab", "data");
      buf.reset();
      vi.advanceTimersByTime(500);
      expect(seen).toEqual([]);
      expect(buf.recentText("tab")).toBe("");
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores empty/whitespace-only finals", () => {
    const buf = createTranscriptBuffer({ onInterviewerTurnEnd: () => {} });
    buf.ingestFinal("mic", "   ");
    expect(buf.recentText("mic")).toBe("");
  });
});
