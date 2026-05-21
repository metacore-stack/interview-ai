export type AudioSource = "tab" | "mic";

export interface TranscriptEvent {
  source: AudioSource;
  text: string;
  isFinal: boolean;
}

export interface SttSession {
  sendAudio: (frame: Buffer | ArrayBuffer | Uint8Array) => void;
  close: () => void;
}

export interface SttProviderOptions {
  apiKey: string;
  source: AudioSource;
  language?: string;
  onTranscript: (event: TranscriptEvent) => void;
  onError?: (err: Error) => void;
  onClose?: () => void;
}

export interface SttProvider {
  open: (opts: SttProviderOptions) => SttSession;
}
