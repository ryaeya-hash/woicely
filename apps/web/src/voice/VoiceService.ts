/** Swappable voice assistant contract consumed by the UI layer. */

export type VoiceErrorCode =
  | "unsupported"
  | "insecure-context"
  | "not-allowed"
  | "service-not-allowed"
  | "audio-capture"
  | "no-speech"
  | "network"
  | "language-not-supported"
  | "aborted"
  | "synthesis-error";

export interface VoiceError {
  code: VoiceErrorCode;
  message: string;
  fix?: string;
}

export interface VoiceDebugEvent {
  timestamp: string;
  event: string;
  detail?: string;
}

export interface VoiceInfo {
  name: string;
  lang: string;
  localService?: boolean;
  default?: boolean;
}

export interface VoiceListenCallbacks {
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (error: VoiceError) => void;
  onEnd: () => void;
  /** Fired once SpeechRecognition locks onto the audio capture stream (onaudiostart). */
  onAudioReady?: () => void;
  /** Optional microphone intensity updates from voice services that own capture. */
  onAudioLevel?: (level: number) => void;
}

export interface VoiceSpeakCallbacks {
  onStart?: () => void;
  /** Called when speech finishes naturally (interrupted=false) or was stopped early (interrupted=true). */
  onEnd?: (interrupted?: boolean) => void;
  onError?: (error: VoiceError) => void;
  /** Called once when the device has no installed voice matching the requested language. */
  onNoVoice?: (lang: string) => void;
}

export interface VoiceSpeakOptions {
  /** Queue chunks onto active speech instead of cancelling current playback. */
  append?: boolean;
  /** Playback rate multiplier (default 1.16 for snappy conversational cadence). */
  rate?: number;
  /** Playback pitch multiplier (0.5 to 2.0, default 1.0). */
  pitch?: number;
  /** Preferred browser TTS voice name substring (case-insensitive). */
  preferredVoice?: string | null;
}

export interface VoiceService {
  /** Whether speech recognition (STT) is supported in this environment. */
  isSupported(): boolean;
  /** Begin listening for speech in the given language code/locale. */
  startListening(lang: string, callbacks: VoiceListenCallbacks): boolean;
  /** Manually stop listening without emitting an error. */
  stopListening(): void;
  /** Clean text, split into sentence chunks, and speak aloud in the chosen language. */
  speak(
    text: string,
    lang: string,
    callbacks?: VoiceSpeakCallbacks,
    options?: VoiceSpeakOptions,
  ): void;
  /** Immediately interrupt and silence any active speech output. */
  stopSpeaking(): void;
  /** Return installed voices matching the optional language code/locale. */
  getVoices(lang?: string): VoiceInfo[];
  /** Register an optional listener for voice lifecycle debug events (dev diagnostics). */
  setDebugListener?(listener: ((entry: VoiceDebugEvent) => void) | null): void;
}
