// Per-connection session. Owns:
//   - 2× Deepgram sockets (tab + mic)
//   - the transcript buffer
//   - the answer-streaming abort controller
//   - send() helper that drops if the socket is closed

import { randomUUID } from "node:crypto";
import type { WebSocket } from "ws";
import { streamAnswer } from "../ai/answer.js";
import { shouldAnswer } from "../ai/trigger.js";
import type { Env } from "../env.js";
import type { AppJwt } from "../auth/jwt.js";
import type { FastifyBaseLogger } from "fastify";
import type { SttProvider, SttSession } from "../stt/types.js";
import type { AudioSource } from "../stt/types.js";
import { parseAudioFrame } from "./frame.js";
import type { ClientMessage, ServerMessage } from "./messages.js";
import {
  createTranscriptBuffer,
  type TranscriptBuffer,
} from "./transcript-buffer.js";

export interface SessionDeps {
  env: Env;
  log: FastifyBaseLogger;
  ws: WebSocket;
  user: AppJwt;
  sttProvider: SttProvider;
}

export class WsSession {
  readonly id: string = randomUUID();
  private readonly deps: SessionDeps;
  private readonly sttSessions: Partial<Record<AudioSource, SttSession>> = {};
  private readonly buffer: TranscriptBuffer;
  private answerAbort: AbortController | null = null;
  private answeringBusy = false;
  private closed = false;

  constructor(deps: SessionDeps) {
    this.deps = deps;
    this.buffer = createTranscriptBuffer({
      onInterviewerTurnEnd: (text) => {
        void this.maybeAnswer(text, "auto");
      },
    });
  }

  start(): void {
    this.sttSessions.tab = this.openStt("tab");
    this.sttSessions.mic = this.openStt("mic");
    this.send({ type: "ready", session_id: this.id });
  }

  handleBinary(buf: Buffer): void {
    let frame: ReturnType<typeof parseAudioFrame>;
    try {
      frame = parseAudioFrame(buf);
    } catch (err) {
      this.deps.log.warn({ err }, "bad audio frame");
      this.send({
        type: "error",
        code: "bad_frame",
        message: (err as Error).message,
      });
      return;
    }
    const stt = this.sttSessions[frame.source];
    if (stt) stt.sendAudio(frame.pcm);
  }

  handleText(raw: string): void {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw) as ClientMessage;
    } catch {
      this.send({ type: "error", code: "bad_json", message: "invalid JSON" });
      return;
    }
    switch (msg.type) {
      case "force_trigger":
        this.buffer.forceFlush();
        break;
      case "cancel_answer":
        this.cancelAnswer();
        break;
      case "ping":
        this.send({ type: "pong" });
        break;
      default:
        this.send({
          type: "error",
          code: "unknown_message",
          message: `unknown type`,
        });
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.cancelAnswer();
    this.buffer.reset();
    for (const s of Object.values(this.sttSessions)) {
      try {
        s?.close();
      } catch {
        // ignore
      }
    }
  }

  private openStt(source: AudioSource): SttSession {
    if (!this.deps.env.DEEPGRAM_API_KEY) {
      this.send({
        type: "error",
        code: "stt_disabled",
        message: "DEEPGRAM_API_KEY not configured on server",
      });
      throw new Error("DEEPGRAM_API_KEY missing");
    }
    return this.deps.sttProvider.open({
      apiKey: this.deps.env.DEEPGRAM_API_KEY,
      source,
      onTranscript: (ev) => {
        this.send({
          type: "transcript",
          source: ev.source,
          text: ev.text,
          is_final: ev.isFinal,
        });
        if (ev.isFinal) this.buffer.ingestFinal(ev.source, ev.text);
      },
      onError: (err) => {
        this.deps.log.error({ err, source }, "stt error");
        this.send({
          type: "error",
          code: "stt_error",
          message: `${source}: ${err.message}`,
        });
      },
    });
  }

  private cancelAnswer(): void {
    if (this.answerAbort) {
      this.answerAbort.abort();
      this.answerAbort = null;
    }
  }

  private async maybeAnswer(
    interviewerText: string,
    reason: "auto" | "manual",
  ): Promise<void> {
    if (this.closed || this.answeringBusy) return;
    if (interviewerText.trim() === "") return;
    if (!this.deps.env.OPENAI_API_KEY) {
      this.send({
        type: "error",
        code: "openai_disabled",
        message: "OPENAI_API_KEY not configured",
      });
      return;
    }

    let go: boolean;
    if (reason === "manual") {
      go = true;
    } else {
      try {
        go = await shouldAnswer({
          apiKey: this.deps.env.OPENAI_API_KEY,
          model: this.deps.env.OPENAI_TRIGGER_MODEL,
          interviewerText,
        });
      } catch (err) {
        this.deps.log.warn({ err }, "trigger classifier failed");
        return;
      }
    }
    if (!go) return;

    this.answeringBusy = true;
    this.send({ type: "answer_start", reason });

    const abort = new AbortController();
    this.answerAbort = abort;

    try {
      await streamAnswer({
        apiKey: this.deps.env.OPENAI_API_KEY,
        model: this.deps.env.OPENAI_ANSWER_MODEL,
        interviewerText,
        candidateText: this.buffer.recentText("mic"),
        signal: abort.signal,
        onDelta: (text) => this.send({ type: "answer_delta", text }),
      });
      this.send({ type: "answer_end" });
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        this.deps.log.error({ err }, "answer stream failed");
        this.send({
          type: "error",
          code: "answer_failed",
          message: (err as Error).message,
        });
      }
    } finally {
      this.answeringBusy = false;
      if (this.answerAbort === abort) this.answerAbort = null;
    }
  }

  private send(msg: ServerMessage): void {
    if (this.closed) return;
    if (this.deps.ws.readyState !== 1) return; // OPEN
    try {
      this.deps.ws.send(JSON.stringify(msg));
    } catch (err) {
      this.deps.log.warn({ err }, "ws send failed");
    }
  }
}
