export type AudioSource = "tab" | "mic";

export interface TranscriptEvent {
  source: AudioSource;
  text: string;
  isFinal: boolean;
}

export interface DeepgramSession {
  sendAudio: (frame: ArrayBuffer) => void;
  close: () => void;
}

export type TranscriptHandler = (event: TranscriptEvent) => void;
