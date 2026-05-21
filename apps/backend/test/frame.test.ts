import { describe, expect, it } from "vitest";
import {
  encodeAudioFrame,
  parseAudioFrame,
  SOURCE_MIC,
  SOURCE_TAB,
} from "../src/ws/frame.js";

describe("audio frame protocol", () => {
  it("parses a tab frame", () => {
    const buf = Buffer.concat([Buffer.from([SOURCE_TAB]), Buffer.from([1, 0, 2, 0])]);
    const f = parseAudioFrame(buf);
    expect(f.source).toBe("tab");
    expect(f.pcm.length).toBe(4);
  });

  it("parses a mic frame", () => {
    const buf = Buffer.concat([Buffer.from([SOURCE_MIC]), Buffer.from([3, 0, 4, 0])]);
    const f = parseAudioFrame(buf);
    expect(f.source).toBe("mic");
  });

  it("rejects unknown source tag", () => {
    const buf = Buffer.concat([Buffer.from([0xff]), Buffer.from([0, 0])]);
    expect(() => parseAudioFrame(buf)).toThrow(/unknown source tag/);
  });

  it("rejects too-short frame", () => {
    expect(() => parseAudioFrame(Buffer.from([SOURCE_TAB]))).toThrow(/too short/);
  });

  it("rejects odd PCM length", () => {
    const buf = Buffer.concat([Buffer.from([SOURCE_TAB]), Buffer.from([1, 0, 2])]);
    expect(() => parseAudioFrame(buf)).toThrow(/multiple of 2/);
  });

  it("encode then parse is a round-trip", () => {
    const pcm = Buffer.from([10, 0, 20, 0, 30, 0, 40, 0]);
    const f = parseAudioFrame(encodeAudioFrame("mic", pcm));
    expect(f.source).toBe("mic");
    expect(f.pcm.equals(pcm)).toBe(true);
  });
});
