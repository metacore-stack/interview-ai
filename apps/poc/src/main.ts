import { startAudioPipeline, type AudioPipeline } from "./audio";
import { loadEnv } from "./env";
import { shouldAnswer, streamAnswer } from "./llm";
import { openDeepgramSession } from "./stt";
import { TranscriptBuffer } from "./transcript-buffer";
import type { AudioSource, DeepgramSession, TranscriptEvent } from "./types";
import {
  appendAnswerChunk,
  bindUI,
  clearAnswer,
  rendererForSource,
  setStatus,
  showAnswerError,
  showAnswerPending,
} from "./ui";

interface RunningSession {
  pipeline: AudioPipeline;
  sessions: Record<AudioSource, DeepgramSession>;
  buffer: TranscriptBuffer;
  answerAbort: AbortController | null;
}

const els = bindUI();
const renderers = {
  tab: rendererForSource("tab", els),
  mic: rendererForSource("mic", els),
} as const;

let current: RunningSession | null = null;
let busyAnswering = false;

els.btnStart.addEventListener("click", () => {
  void start();
});
els.btnStop.addEventListener("click", () => {
  void stop();
});
els.btnTrigger.addEventListener("click", () => {
  if (current) current.buffer.forceFlush();
});

async function start(): Promise<void> {
  if (current) return;

  let env: ReturnType<typeof loadEnv>;
  try {
    env = loadEnv();
  } catch (err) {
    setStatus(els, "error", "env error");
    showAnswerError(els, (err as Error).message);
    return;
  }

  setStatus(els, "connecting", "requesting permissions…");
  els.btnStart.disabled = true;

  renderers.tab.clear();
  renderers.mic.clear();
  clearAnswer(els);

  const buffer = new TranscriptBuffer((interviewerText) => {
    void maybeAnswer(env, buffer, interviewerText);
  });

  const handleTranscript = (event: TranscriptEvent): void => {
    renderers[event.source].push(event.text, event.isFinal);
    if (event.isFinal) {
      buffer.ingestFinal(event.source, event.text);
    }
  };

  const handleSttError = (err: Error): void => {
    setStatus(els, "error", "stt error");
    showAnswerError(els, err.message);
  };

  const sessions: Record<AudioSource, DeepgramSession> = {
    tab: openDeepgramSession({
      apiKey: env.deepgramApiKey,
      source: "tab",
      onTranscript: handleTranscript,
      onError: handleSttError,
    }),
    mic: openDeepgramSession({
      apiKey: env.deepgramApiKey,
      source: "mic",
      onTranscript: handleTranscript,
      onError: handleSttError,
    }),
  };

  let pipeline: AudioPipeline;
  try {
    pipeline = await startAudioPipeline((source, frame) => {
      sessions[source].sendAudio(frame);
    });
  } catch (err) {
    sessions.tab.close();
    sessions.mic.close();
    setStatus(els, "error", "capture failed");
    showAnswerError(els, (err as Error).message);
    els.btnStart.disabled = false;
    return;
  }

  current = { pipeline, sessions, buffer, answerAbort: null };
  setStatus(els, "live", "live");
  els.btnStop.disabled = false;
  els.btnTrigger.disabled = false;
}

async function stop(): Promise<void> {
  if (!current) return;
  const c = current;
  current = null;
  if (c.answerAbort) c.answerAbort.abort();
  c.buffer.reset();
  c.sessions.tab.close();
  c.sessions.mic.close();
  try {
    await c.pipeline.stop();
  } catch {
    // ignore
  }
  setStatus(els, "idle", "idle");
  els.btnStart.disabled = false;
  els.btnStop.disabled = true;
  els.btnTrigger.disabled = true;
  busyAnswering = false;
}

async function maybeAnswer(
  env: ReturnType<typeof loadEnv>,
  buffer: TranscriptBuffer,
  interviewerText: string,
): Promise<void> {
  if (!current || busyAnswering) return;
  if (interviewerText.trim() === "") return;

  let shouldGo: boolean;
  try {
    shouldGo = await shouldAnswer({
      apiKey: env.openaiApiKey,
      model: env.triggerModel,
      interviewerText,
    });
  } catch (err) {
    showAnswerError(els, `Trigger classifier failed: ${(err as Error).message}`);
    return;
  }

  if (!shouldGo || !current) return;

  busyAnswering = true;
  showAnswerPending(els);

  const abort = new AbortController();
  current.answerAbort = abort;
  let accumulated = "";

  try {
    await streamAnswer({
      apiKey: env.openaiApiKey,
      model: env.answerModel,
      interviewerText,
      candidateText: buffer.recentText("mic"),
      signal: abort.signal,
      onChunk: (delta) => {
        accumulated += delta;
        appendAnswerChunk(els, accumulated);
      },
    });
  } catch (err) {
    if ((err as Error).name !== "AbortError") {
      showAnswerError(els, `Answer failed: ${(err as Error).message}`);
    }
  } finally {
    busyAnswering = false;
    if (current) current.answerAbort = null;
  }
}
