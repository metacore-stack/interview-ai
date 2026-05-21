// Binary frame protocol between extension and backend.
//
// Layout: [ 1-byte source tag | N bytes of Int16 PCM @ 16 kHz mono ]
//   source tag 0x00 = tab
//   source tag 0x01 = mic
//
// Anything else throws — caller treats as a protocol violation and disconnects.

import type { AudioSource } from "../stt/types.js";

export const SOURCE_TAB = 0x00 as const;
export const SOURCE_MIC = 0x01 as const;

export interface ParsedFrame {
  source: AudioSource;
  pcm: Buffer;
}

export function parseAudioFrame(buf: Buffer): ParsedFrame {
  if (buf.length < 2) {
    throw new Error("audio frame too short");
  }
  const tag = buf[0];
  const pcm = buf.subarray(1);
  if (pcm.length % 2 !== 0) {
    throw new Error("PCM payload must be a multiple of 2 bytes (Int16)");
  }
  if (tag === SOURCE_TAB) return { source: "tab", pcm };
  if (tag === SOURCE_MIC) return { source: "mic", pcm };
  throw new Error(`unknown source tag 0x${tag?.toString(16) ?? "??"}`);
}

export function encodeAudioFrame(source: AudioSource, pcm: Buffer): Buffer {
  const tag = source === "tab" ? SOURCE_TAB : SOURCE_MIC;
  const out = Buffer.alloc(pcm.length + 1);
  out[0] = tag;
  pcm.copy(out, 1);
  return out;
}
