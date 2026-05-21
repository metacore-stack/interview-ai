import { renderMarkdown } from "./markdown";
import type { AudioSource } from "./types";

type StatusKind = "idle" | "connecting" | "live" | "error";

interface Elements {
  btnStart: HTMLButtonElement;
  btnStop: HTMLButtonElement;
  btnTrigger: HTMLButtonElement;
  status: HTMLSpanElement;
  transcriptTab: HTMLDivElement;
  transcriptMic: HTMLDivElement;
  answer: HTMLDivElement;
}

function qs<T extends HTMLElement>(sel: string): T {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`Missing element ${sel}`);
  return el;
}

export function bindUI(): Elements {
  return {
    btnStart: qs<HTMLButtonElement>("#btn-start"),
    btnStop: qs<HTMLButtonElement>("#btn-stop"),
    btnTrigger: qs<HTMLButtonElement>("#btn-trigger"),
    status: qs<HTMLSpanElement>("#status"),
    transcriptTab: qs<HTMLDivElement>("#transcript-tab"),
    transcriptMic: qs<HTMLDivElement>("#transcript-mic"),
    answer: qs<HTMLDivElement>("#answer"),
  };
}

export function setStatus(els: Elements, kind: StatusKind, label: string): void {
  els.status.className = `status ${kind}`;
  els.status.textContent = label;
}

interface TranscriptPaneState {
  interimEl: HTMLSpanElement | null;
}

export function createTranscriptRenderer(el: HTMLDivElement) {
  const state: TranscriptPaneState = { interimEl: null };

  return {
    push(text: string, isFinal: boolean): void {
      if (isFinal) {
        if (state.interimEl) {
          state.interimEl.remove();
          state.interimEl = null;
        }
        const line = document.createElement("div");
        line.className = "line final";
        line.textContent = text;
        el.appendChild(line);
      } else {
        if (!state.interimEl) {
          const line = document.createElement("div");
          line.className = "line interim";
          state.interimEl = document.createElement("span");
          line.appendChild(state.interimEl);
          el.appendChild(line);
        }
        state.interimEl.textContent = text;
      }
      el.scrollTop = el.scrollHeight;
    },
    clear(): void {
      el.replaceChildren();
      state.interimEl = null;
    },
  };
}

export function clearAnswer(els: Elements): void {
  els.answer.replaceChildren();
}

export function appendAnswerChunk(els: Elements, fullMarkdown: string): void {
  els.answer.innerHTML = renderMarkdown(fullMarkdown);
  els.answer.scrollTop = els.answer.scrollHeight;
}

export function showAnswerError(els: Elements, message: string): void {
  els.answer.innerHTML = `<p class="placeholder" style="color:var(--danger)">${message}</p>`;
}

export function showAnswerPending(els: Elements): void {
  els.answer.innerHTML = `<p class="placeholder">Generating answer…</p>`;
}

export function rendererForSource(
  source: AudioSource,
  els: Elements,
): ReturnType<typeof createTranscriptRenderer> {
  return source === "tab"
    ? createTranscriptRenderer(els.transcriptTab)
    : createTranscriptRenderer(els.transcriptMic);
}
