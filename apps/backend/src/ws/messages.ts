// JSON message envelopes sent over the WS (extension ↔ backend).
// Audio bytes are framed binary; JSON is for control + transcripts + answers.

import type { AudioSource } from "../stt/types.js";

export type ClientMessage =
  | { type: "force_trigger" }
  | { type: "cancel_answer" }
  | { type: "ping" };

export type ServerMessage =
  | { type: "ready"; session_id: string }
  | { type: "error"; code: string; message: string }
  | {
      type: "transcript";
      source: AudioSource;
      text: string;
      is_final: boolean;
    }
  | { type: "answer_start"; reason: "auto" | "manual" }
  | { type: "answer_delta"; text: string }
  | { type: "answer_end" }
  | { type: "pong" };
