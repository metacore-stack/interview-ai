// Captures mic + a user-chosen browser tab/window, pipes each through the
// pcm-processor AudioWorklet, and emits 16 kHz Int16 PCM frames per source.
//
// Tab capture in a plain web page uses getDisplayMedia({ audio: true }). In the
// real extension this is replaced by chrome.tabCapture.getMediaStreamId().

import pcmProcessorUrl from "./pcm-processor.ts?worker&url";
import type { AudioSource } from "./types";

export interface AudioFrameHandler {
  (source: AudioSource, frame: ArrayBuffer): void;
}

export interface AudioPipeline {
  stop: () => Promise<void>;
}

export async function startAudioPipeline(
  onFrame: AudioFrameHandler,
): Promise<AudioPipeline> {
  // Order matters: ask for screen-share first (interviewer audio). If the user
  // cancels, we abort cleanly before grabbing the mic.
  const tabStream = await navigator.mediaDevices.getDisplayMedia({
    audio: true,
    video: { width: 1, height: 1, frameRate: 1 },
  });
  const tabAudioTracks = tabStream.getAudioTracks();
  if (tabAudioTracks.length === 0) {
    tabStream.getTracks().forEach((t) => t.stop());
    throw new Error(
      "Screen share returned no audio track. In Chrome's picker, tick 'Share tab audio' or 'Share system audio'.",
    );
  }

  let micStream: MediaStream;
  try {
    micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });
  } catch (err) {
    tabStream.getTracks().forEach((t) => t.stop());
    throw err;
  }

  const audioCtx = new AudioContext();
  await audioCtx.audioWorklet.addModule(pcmProcessorUrl);

  // Pipe captured tab audio back to the speakers so the user still hears the
  // call. Without this, getDisplayMedia silently mutes the source tab.
  const tabPlayback = audioCtx.createMediaStreamSource(
    new MediaStream(tabAudioTracks),
  );
  tabPlayback.connect(audioCtx.destination);

  const tabNode = createWorkletForStream(audioCtx, tabStream, "tab", onFrame);
  const micNode = createWorkletForStream(audioCtx, micStream, "mic", onFrame);

  return {
    stop: async () => {
      tabNode.disconnect();
      micNode.disconnect();
      tabPlayback.disconnect();
      tabStream.getTracks().forEach((t) => t.stop());
      micStream.getTracks().forEach((t) => t.stop());
      await audioCtx.close();
    },
  };
}

function createWorkletForStream(
  audioCtx: AudioContext,
  stream: MediaStream,
  source: AudioSource,
  onFrame: AudioFrameHandler,
): AudioWorkletNode {
  const src = audioCtx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(audioCtx, "pcm-processor", {
    numberOfInputs: 1,
    numberOfOutputs: 0,
    channelCount: 1,
    channelCountMode: "explicit",
    channelInterpretation: "speakers",
  });
  node.port.onmessage = (ev: MessageEvent<ArrayBuffer>) => {
    onFrame(source, ev.data);
  };
  src.connect(node);
  return node;
}
