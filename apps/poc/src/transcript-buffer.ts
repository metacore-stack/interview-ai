// Rolling per-speaker buffer with simple "speaker turn ended" detection.
// On final transcript from the interviewer, debounce ~700ms; if no further
// finals arrive in that window, fire onTurnEnd with the accumulated text.

import type { AudioSource } from "./types";

const WINDOW_MS = 30_000;
const TURN_END_DEBOUNCE_MS = 700;

interface BufferEntry {
  text: string;
  at: number;
}

export class TranscriptBuffer {
  private readonly buffers: Record<AudioSource, BufferEntry[]> = {
    tab: [],
    mic: [],
  };
  private turnEndTimer: number | undefined;

  constructor(private readonly onInterviewerTurnEnd: (recent: string) => void) {}

  ingestFinal(source: AudioSource, text: string): void {
    const trimmed = text.trim();
    if (trimmed === "") return;
    this.buffers[source].push({ text: trimmed, at: Date.now() });
    this.evict();

    if (source === "tab") {
      if (this.turnEndTimer !== undefined) {
        window.clearTimeout(this.turnEndTimer);
      }
      this.turnEndTimer = window.setTimeout(() => {
        this.turnEndTimer = undefined;
        this.onInterviewerTurnEnd(this.recentText("tab"));
      }, TURN_END_DEBOUNCE_MS);
    }
  }

  recentText(source: AudioSource): string {
    this.evict();
    return this.buffers[source].map((e) => e.text).join(" ");
  }

  forceFlush(): void {
    if (this.turnEndTimer !== undefined) {
      window.clearTimeout(this.turnEndTimer);
      this.turnEndTimer = undefined;
    }
    this.onInterviewerTurnEnd(this.recentText("tab"));
  }

  reset(): void {
    if (this.turnEndTimer !== undefined) {
      window.clearTimeout(this.turnEndTimer);
      this.turnEndTimer = undefined;
    }
    this.buffers.tab = [];
    this.buffers.mic = [];
  }

  private evict(): void {
    const cutoff = Date.now() - WINDOW_MS;
    (Object.keys(this.buffers) as AudioSource[]).forEach((src) => {
      this.buffers[src] = this.buffers[src].filter((e) => e.at >= cutoff);
    });
  }
}
