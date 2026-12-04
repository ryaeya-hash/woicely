/** Web Speech API (SpeechRecognition + speechSynthesis) implementation of VoiceService. */

import { resolveVoiceLocale } from "./languages.ts";
import { containsKannada, transliterateKannada } from "./kannadaSpeech.ts";
import { cleanTextForSpeech, splitIntoSentenceChunks } from "./textCleanup.ts";
import type {
  VoiceDebugEvent,
  VoiceError,
  VoiceInfo,
  VoiceListenCallbacks,
  VoiceService,
  VoiceSpeakCallbacks,
  VoiceSpeakOptions,
} from "./VoiceService.ts";

export interface SpeechRecognitionResultLike {
  readonly isFinal?: boolean;
  readonly length: number;
  [index: number]: { readonly transcript: string; readonly confidence?: number } | undefined;
}

export interface SpeechRecognitionEventLike {
  readonly resultIndex?: number;
  readonly results: ArrayLike<SpeechRecognitionResultLike>;
}

export interface SpeechRecognitionErrorEventLike {
  readonly error: string;
  readonly message?: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives?: number;
  onstart?: (() => void) | null;
  onaudiostart?: (() => void) | null;
  onspeechstart?: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export interface UtteranceLike {
  text: string;
  lang: string;
  voice: unknown;
  rate: number;
  pitch?: number;
  volume?: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event?: unknown) => void) | null;
}

export interface SpeechSynthesisLike {
  speaking?: boolean;
  pending?: boolean;
  onvoiceschanged?: (() => void) | null;
  getVoices(): VoiceInfo[];
  speak(utterance: UtteranceLike): void;
  cancel(): void;
}

export interface TimerAdapter {
  setTimeout(fn: () => void, ms: number): ReturnType<typeof globalThis.setTimeout>;
  clearTimeout(id: ReturnType<typeof globalThis.setTimeout>): void;
}

export interface BrowserVoiceServiceDeps {
  createRecognition?: (() => SpeechRecognitionLike) | null;
  speechSynthesis?: SpeechSynthesisLike | null;
  createUtterance?: (text: string) => UtteranceLike;
  timers?: TimerAdapter;
  silenceTimeoutMs?: number;
  finalSettleMs?: number;
  isDev?: boolean;
  isSecureContext?: () => boolean;
  onDebug?: (entry: VoiceDebugEvent) => void;
}

const DEFAULT_SILENCE_TIMEOUT_MS = 1200;
const DEFAULT_FINAL_SETTLE_MS = 650;
const DEFAULT_SPEECH_RATE = 1.16;

function getDefaultRecognitionFactory(): (() => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
  return Ctor ? () => new Ctor() : null;
}

function getDefaultSpeechSynthesis(): SpeechSynthesisLike | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return null;
  }
  return window.speechSynthesis as unknown as SpeechSynthesisLike;
}

function defaultCreateUtterance(text: string): UtteranceLike {
  if (typeof SpeechSynthesisUtterance !== "undefined") {
    return new SpeechSynthesisUtterance(text) as unknown as UtteranceLike;
  }
  return {
    text,
    lang: "",
    voice: null,
    rate: 0.98,
    pitch: 1,
    volume: 1,
    onstart: null,
    onend: null,
    onerror: null,
  };
}

/**
 * Score TTS voices so neural/online/Google voices win over legacy robotic
 * SAPI5 desktop voices (e.g. Microsoft David, Ravi, Heera) that crackle on Windows.
 */
export function rankVoiceQuality(voice: VoiceInfo, targetLocale: string): number {
  const name = voice.name.toLowerCase();
  const lang = voice.lang.toLowerCase();
  const target = targetLocale.toLowerCase();
  const baseLang = target.split("-")[0];

  let score = 0;
  if (lang === target) {
    score += 40;
  } else if (lang.startsWith(`${baseLang}-`) || lang === baseLang) {
    score += 20;
  }

  // Strongly prefer modern neural/online/Google voices.
  if (
    name.includes("natural") ||
    name.includes("online") ||
    name.includes("neural") ||
    name.includes("google") ||
    name.includes("aria") ||
    name.includes("neerja") ||
    name.includes("swara") ||
    name.includes("aarohi") ||
    name.includes("sapna") ||
    name.includes("gagan") ||
    name.includes("manohar") ||
    name.includes("kavya") ||
    name.includes("shreya") ||
    name.includes("prabhat") ||
    name.includes("ava") ||
    name.includes("samantha") ||
    name.includes("premium") ||
    name.includes("enhanced")
  ) {
    score += 120;
  }

  // Remote voices in Chromium/Edge are usually higher-quality cloud neural streams.
  if (voice.localService === false) {
    score += 35;
  }

  // Slightly penalize legacy robotic Windows desktop SAPI5 voices when better exist.
  if (
    name.includes("david") ||
    name.includes("zira") ||
    name.includes("ravi") ||
    name.includes("heera") ||
    name.includes("mark") ||
    name.includes("kalpana") ||
    name.includes("hemant")
  ) {
    score -= 30;
  }

  return score;
}

export function isMicrophoneSecureOrigin(): boolean {
  if (typeof window === "undefined") {
    return true;
  }
  const host = window.location?.hostname ?? "";
  if (host === "localhost" || host === "127.0.0.1" || host === "[::1]") {
    return true;
  }
  return Boolean(window.isSecureContext);
}

function isDevEnvironment(): boolean {
  try {
    const meta = import.meta as unknown as { env?: { DEV?: boolean } };
    return Boolean(meta.env?.DEV);
  } catch {
    return false;
  }
}

export function mapRecognitionError(code: string): VoiceError {
  switch (code) {
    case "not-allowed":
      return {
        code: "not-allowed",
        message: "Microphone access was blocked (not-allowed).",
        fix: "Click the lock or site icon in your browser address bar, allow Microphone, and reload.",
      };
    case "service-not-allowed":
      return {
        code: "service-not-allowed",
        message: "Speech recognition service is blocked (service-not-allowed).",
        fix: "Enable speech/microphone permissions in browser settings or switch to Chrome or Edge.",
      };
    case "audio-capture":
      return {
        code: "audio-capture",
        message: "No microphone signal could be captured (audio-capture).",
        fix: "Check your active mic in OS sound settings and close other apps using the mic.",
      };
    case "no-speech":
      return {
        code: "no-speech",
        message: "No speech was detected (no-speech).",
        fix: "Speak closer to the microphone and confirm the live mic level bar moves.",
      };
    case "network":
      return {
        code: "network",
        message: "Speech recognition hit a network error (network).",
        fix: "Check your internet connection or VPN/firewall (browser STT needs speech server access).",
      };
    case "language-not-supported":
      return {
        code: "language-not-supported",
        message: "Selected voice language is not supported by this browser (language-not-supported).",
        fix: "Switch the voice language selector next to the mic to English or Hindi.",
      };
    case "aborted":
      return {
        code: "aborted",
        message: "Voice recognition was aborted before finishing (aborted).",
        fix: "Tap the mic once cleanly and wait for listening to start before speaking.",
      };
    default:
      return {
        code: "network",
        message: `Voice recognition error (${code || "unknown"}).`,
        fix: "Tap Try again, or use the Type button if speech recognition stays unavailable.",
      };
  }
}

export class BrowserVoiceService implements VoiceService {
  private readonly recognitionFactory: (() => SpeechRecognitionLike) | null;
  private readonly synthesis: SpeechSynthesisLike | null;
  private readonly createUtterance: (text: string) => UtteranceLike;
  private readonly timers: TimerAdapter;
  private readonly silenceTimeoutMs: number;
  private readonly finalSettleMs: number;
  private readonly isDev: boolean;
  private readonly checkSecureContext: () => boolean;
  private debugListener: ((entry: VoiceDebugEvent) => void) | null;

  private activeRecognition: SpeechRecognitionLike | null = null;
  private activeListenCallbacks: VoiceListenCallbacks | null = null;
  private silenceTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  private isListening = false;
  private manualStop = false;
  private finalized = false;
  private latestTranscript = "";

  private speakRunId = 0;
  private isSpeaking = false;
  private speechQueue: string[] = [];
  private activeSpeakRate = DEFAULT_SPEECH_RATE;
  private activeSpeakPitch = 1;
  private activeSpeakCallbacks: VoiceSpeakCallbacks | null = null;
  private readonly activeUtterances = new Set<UtteranceLike>();
  private speakDelayTimer: ReturnType<typeof globalThis.setTimeout> | null = null;

  constructor(deps: BrowserVoiceServiceDeps = {}) {
    this.recognitionFactory =
      deps.createRecognition === undefined
        ? getDefaultRecognitionFactory()
        : deps.createRecognition;
    this.synthesis =
      deps.speechSynthesis === undefined
        ? getDefaultSpeechSynthesis()
        : deps.speechSynthesis;
    this.createUtterance = deps.createUtterance ?? defaultCreateUtterance;
    this.timers = deps.timers ?? {
      setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
      clearTimeout: (id) => globalThis.clearTimeout(id),
    };
    this.silenceTimeoutMs = deps.silenceTimeoutMs ?? DEFAULT_SILENCE_TIMEOUT_MS;
    this.finalSettleMs = deps.finalSettleMs ?? DEFAULT_FINAL_SETTLE_MS;
    this.isDev = deps.isDev ?? isDevEnvironment();
    this.checkSecureContext = deps.isSecureContext ?? isMicrophoneSecureOrigin;
    this.debugListener = deps.onDebug ?? null;
  }

  setDebugListener(listener: ((entry: VoiceDebugEvent) => void) | null): void {
    this.debugListener = listener;
  }

  private logEvent(event: string, detail?: string): void {
    const entry: VoiceDebugEvent = {
      timestamp: new Date().toLocaleTimeString(),
      event,
      detail,
    };
    if (this.isDev) {
      // Development diagnostics for SpeechRecognition lifecycle & errors.
      console.debug(`[Voice] ${event}${detail ? ` — ${detail}` : ""}`);
    }
    this.debugListener?.(entry);
  }

  isSupported(): boolean {
    return this.recognitionFactory !== null;
  }

  startListening(lang: string, callbacks: VoiceListenCallbacks): boolean {
    if (this.isListening) {
      this.logEvent("guard:already-running", "Ignored startListening while active");
      return false;
    }

    // Refuse to start SpeechRecognition while the assistant is speaking so it
    // never hears itself; callers that intentionally interrupt call stopSpeaking() first.
    if (this.isSpeaking || this.synthesis?.speaking || this.synthesis?.pending) {
      this.logEvent("guard:assistant-speaking", "Blocked startListening during TTS");
      return false;
    }

    if (!this.checkSecureContext()) {
      const origin = typeof window !== "undefined" ? window.location.origin : "http";
      this.logEvent("error:insecure-context", origin);
      callbacks.onError({
        code: "insecure-context",
        message: "Microphone requires localhost or HTTPS.",
        fix: "Open this page on http://localhost:5173 or over HTTPS to allow mic access.",
      });
      callbacks.onEnd();
      return false;
    }

    if (!this.recognitionFactory) {
      this.logEvent("error:unsupported", "SpeechRecognition API not present");
      callbacks.onError({
        code: "unsupported",
        message: "Voice works best in Chrome or Edge. You can still type.",
        fix: "Switch to Chrome or Edge, or use the Type button below.",
      });
      callbacks.onEnd();
      return false;
    }

    const locale = resolveVoiceLocale(lang);
    const recognition = this.recognitionFactory();
    recognition.lang = locale;
    // Single-utterance assistant mode captures first syllables faster and avoids
    // long dictation buffer delays in Chromium.
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 3;
    let audioReadyFired = false;

    this.activeRecognition = recognition;
    this.activeListenCallbacks = callbacks;
    this.isListening = true;
    this.manualStop = false;
    this.finalized = false;
    this.latestTranscript = "";

    recognition.onstart = () => {
      this.logEvent("onstart", `lang=${locale}`);
    };

    recognition.onaudiostart = () => {
      this.logEvent("onaudiostart", "Browser opened audio capture");
      if (!audioReadyFired) {
        audioReadyFired = true;
        callbacks.onAudioReady?.();
      }
    };

    recognition.onspeechstart = () => {
      this.logEvent("onspeechstart", "Speech detected by browser");
    };

    recognition.onresult = (event) => {
      if (!this.isListening || this.finalized) {
        return;
      }

      const chunks: string[] = [];
      let allFinal = event.results.length > 0;
      for (let i = 0; i < event.results.length; i += 1) {
        const res = event.results[i];
        let best = res?.[0];
        for (let alternativeIndex = 1; alternativeIndex < (res?.length ?? 0); alternativeIndex += 1) {
          const alternative = res?.[alternativeIndex];
          if (
            alternative?.transcript?.trim() &&
            (alternative.confidence ?? -1) > (best?.confidence ?? 0)
          ) {
            best = alternative;
          }
        }
        const piece = best?.transcript ?? "";
        if (!res?.isFinal) {
          allFinal = false;
        }
        if (piece.trim()) {
          chunks.push(piece.trim());
        }
      }
      const combined = chunks.join(" ").replace(/\s+/g, " ").trim();
      this.latestTranscript = combined;
      this.logEvent(
        "onresult",
        `final=${String(allFinal)} text="${combined || "(empty)"}"`,
      );

      if (combined) {
        callbacks.onInterim(combined);
        this.resetSilenceTimer(
          allFinal ? this.finalSettleMs : this.silenceTimeoutMs,
        );
      }
    };

    recognition.onerror = (event) => {
      this.logEvent("onerror", event.error);
      if (this.isDev) {
        console.warn(`[Voice] SpeechRecognition error: ${event.error}`);
      }
      if (!this.isListening) {
        return;
      }
      // Manual stop calls stop()/abort(), which can trigger an "aborted" event.
      if (this.manualStop && event.error === "aborted") {
        return;
      }
      this.clearSilenceTimer();
      const mapped = mapRecognitionError(event.error);
      this.cleanupRecognition();
      callbacks.onError(mapped);
      callbacks.onEnd();
    };

    recognition.onend = () => {
      this.logEvent("onend", `manualStop=${String(this.manualStop)}`);
      if (!this.isListening) {
        return;
      }
      // If recognition ends naturally with spoken text ready, finalize immediately
      // instead of adding extra silence wait on top of browser VAD.
      if (!this.manualStop && !this.finalized && this.latestTranscript.trim()) {
        const transcript = this.latestTranscript.trim();
        this.finalized = true;
        this.cleanupRecognition();
        callbacks.onFinal(transcript);
        callbacks.onEnd();
        return;
      }
      this.cleanupRecognition();
      callbacks.onEnd();
    };

    try {
      this.logEvent("start()", `lang=${locale}`);
      recognition.start();
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const errName = err instanceof Error ? err.name : "";
      this.logEvent("start:exception", `${errName ? `${errName}: ` : ""}${msg}`);
      this.cleanupRecognition();
      const lower = `${errName} ${msg}`.toLowerCase();
      const mappedCode = lower.includes("notallowed") || lower.includes("permission")
        ? "not-allowed"
        : lower.includes("service")
          ? "service-not-allowed"
          : lower.includes("security")
            ? "service-not-allowed"
            : lower.includes("audio")
              ? "audio-capture"
              : "aborted";
      callbacks.onError(mapRecognitionError(mappedCode));
      callbacks.onEnd();
      return false;
    }
  }

  stopListening(): void {
    if (!this.isListening) {
      return;
    }
    this.manualStop = true;
    this.clearSilenceTimer();
    const recognition = this.activeRecognition;
    const callbacks = this.activeListenCallbacks;
    this.cleanupRecognition();
    try {
      recognition?.stop();
    } catch {
      // Ignore stop errors if already ended
    }
    callbacks?.onEnd();
  }

  getVoices(lang?: string): VoiceInfo[] {
    if (!this.synthesis) {
      return [];
    }
    const allVoices = this.synthesis.getVoices() ?? [];
    if (!lang) {
      return allVoices;
    }
    const locale = resolveVoiceLocale(lang).toLowerCase();
    const baseLang = locale.split("-")[0];
    const matching = allVoices.filter((v) => {
      const vl = v.lang.toLowerCase();
      return vl === locale || vl.startsWith(`${baseLang}-`) || vl === baseLang;
    });
    return [...matching].sort(
      (a, b) => rankVoiceQuality(b, locale) - rankVoiceQuality(a, locale),
    );
  }

  speak(
    text: string,
    lang: string,
    callbacks: VoiceSpeakCallbacks = {},
    options: VoiceSpeakOptions = {},
  ): void {
    const cleaned = cleanTextForSpeech(text);
    if (!cleaned || !this.synthesis) {
      if (!this.isSpeaking) {
        callbacks.onEnd?.();
      }
      return;
    }

    // Never listen while the assistant is speaking.
    if (this.isListening) {
      this.stopListening();
    }

    const locale = resolveVoiceLocale(lang);
    const allVoices = this.synthesis.getVoices() ?? [];
    const matchingVoices = this.getVoices(lang);

    // For Kannada when no native kn-IN voice is installed, transliterate
    // Kannada script into syllable phonetics and speak via an available
    // Indian English / Hindi voice instead of failing silently.
    if (allVoices.length > 0 && matchingVoices.length === 0) {
      if (locale === "kn-IN" || containsKannada(cleaned)) {
        const phonetic = transliterateKannada(cleaned);
        const fallbackLang =
          this.getVoices("en").length > 0
            ? "en"
            : this.getVoices("hi").length > 0
              ? "hi"
              : null;
        if (fallbackLang && phonetic) {
          this.speak(phonetic, fallbackLang, callbacks, options);
          return;
        }
      }
      callbacks.onNoVoice?.(locale);
      if (!this.isSpeaking) {
        callbacks.onEnd?.();
      }
      return;
    }

    const speakable =
      locale !== "kn-IN" && containsKannada(cleaned)
        ? transliterateKannada(cleaned)
        : cleaned;
    const chunks = splitIntoSentenceChunks(speakable);
    if (chunks.length === 0) {
      if (!this.isSpeaking) {
        callbacks.onEnd?.();
      }
      return;
    }

    // Append directly to the active playback queue when streaming sentences in real time.
    const nextRate = options.rate ?? DEFAULT_SPEECH_RATE;
    const nextPitch =
      options.pitch !== undefined
        ? Math.max(0.5, Math.min(2.0, options.pitch))
        : 1;
    this.activeSpeakRate = nextRate;
    this.activeSpeakPitch = nextPitch;
    if (options.append && this.isSpeaking) {
      this.speechQueue.push(...chunks);
      if (callbacks.onStart || callbacks.onEnd || callbacks.onError || callbacks.onNoVoice) {
        this.activeSpeakCallbacks = callbacks;
      }
      return;
    }

    const wasBusy = Boolean(
      this.isSpeaking || this.synthesis.speaking || this.synthesis.pending,
    );
    this.speakRunId += 1;
    const runId = this.speakRunId;
    if (this.speakDelayTimer !== null) {
      this.timers.clearTimeout(this.speakDelayTimer);
      this.speakDelayTimer = null;
    }
    if (wasBusy) {
      this.synthesis.cancel();
    }

    this.isSpeaking = true;
    this.speechQueue = [...chunks];
    this.activeSpeakCallbacks = callbacks;

    const preferredNeedle = options.preferredVoice?.trim().toLowerCase();
    const preferredMatch = preferredNeedle
      ? matchingVoices.find((voice) =>
          voice.name.toLowerCase().includes(preferredNeedle),
        )
      : undefined;
    const selectedVoice = preferredMatch ?? matchingVoices[0] ?? null;
    let started = false;

    const speakNextChunk = () => {
      if (runId !== this.speakRunId || !this.synthesis) {
        return;
      }
      const nextText = this.speechQueue.shift();
      if (!nextText) {
        this.isSpeaking = false;
        const activeCb = this.activeSpeakCallbacks;
        this.activeSpeakCallbacks = null;
        this.activeUtterances.clear();
        activeCb?.onEnd?.(false);
        return;
      }

      const utterance = this.createUtterance(nextText);
      utterance.lang = selectedVoice?.lang || locale;
      utterance.rate = this.activeSpeakRate;
      utterance.pitch = this.activeSpeakPitch;
      utterance.volume = 1;
      if (selectedVoice) {
        utterance.voice = selectedVoice;
      }
      // Retain strong reference until utterance ends so Chromium GC does not clip audio.
      this.activeUtterances.add(utterance);

      utterance.onstart = () => {
        if (runId !== this.speakRunId) {
          return;
        }
        if (!started) {
          started = true;
          this.activeSpeakCallbacks?.onStart?.();
        }
      };

      utterance.onend = () => {
        this.activeUtterances.delete(utterance);
        if (runId !== this.speakRunId) {
          return;
        }
        speakNextChunk();
      };

      utterance.onerror = () => {
        this.activeUtterances.delete(utterance);
        if (runId !== this.speakRunId) {
          return;
        }
        this.isSpeaking = false;
        this.speechQueue = [];
        const activeCb = this.activeSpeakCallbacks;
        this.activeSpeakCallbacks = null;
        activeCb?.onError?.({
          code: "synthesis-error",
          message: "Unable to play voice reply on this device.",
        });
        activeCb?.onEnd?.(true);
      };

      this.synthesis.speak(utterance);
    };

    // Wait briefly only after cancelling an active audio stream so the OS audio
    // buffer resets cleanly without crackling on the first syllable.
    if (wasBusy) {
      this.speakDelayTimer = this.timers.setTimeout(() => {
        this.speakDelayTimer = null;
        speakNextChunk();
      }, 45);
    } else {
      speakNextChunk();
    }
  }

  stopSpeaking(): void {
    this.speakRunId += 1;
    if (this.speakDelayTimer !== null) {
      this.timers.clearTimeout(this.speakDelayTimer);
      this.speakDelayTimer = null;
    }
    const wasSpeaking = this.isSpeaking;
    const callbacks = this.activeSpeakCallbacks;
    this.isSpeaking = false;
    this.speechQueue = [];
    this.activeSpeakCallbacks = null;
    this.activeUtterances.clear();
    if (this.synthesis) {
      try {
        this.synthesis.cancel();
      } catch {
        // Ignore cancel errors
      }
    }
    if (wasSpeaking) {
      callbacks?.onEnd?.(true);
    }
  }

  private resetSilenceTimer(delayMs: number = this.silenceTimeoutMs): void {
    this.clearSilenceTimer();
    this.silenceTimer = this.timers.setTimeout(() => {
      this.silenceTimer = null;
      if (!this.isListening || this.finalized) {
        return;
      }
      const transcript = this.latestTranscript.trim();
      const callbacks = this.activeListenCallbacks;
      const recognition = this.activeRecognition;
      this.finalized = true;
      this.cleanupRecognition();
      try {
        recognition?.stop();
      } catch {
        // Ignore
      }
      if (transcript && callbacks) {
        callbacks.onFinal(transcript);
      }
      callbacks?.onEnd();
    }, delayMs);
  }

  private clearSilenceTimer(): void {
    if (this.silenceTimer !== null) {
      this.timers.clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }
  }

  private cleanupRecognition(): void {
    this.clearSilenceTimer();
    if (this.activeRecognition) {
      this.activeRecognition.onstart = null;
      this.activeRecognition.onaudiostart = null;
      this.activeRecognition.onspeechstart = null;
      this.activeRecognition.onresult = null;
      this.activeRecognition.onerror = null;
      this.activeRecognition.onend = null;
    }
    this.activeRecognition = null;
    this.activeListenCallbacks = null;
    this.isListening = false;
  }
}
