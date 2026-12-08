/** NoteBloom speech capture backed by Gemini audio transcription. */

import { API_BASE_URL, getToken } from "../lib/auth.ts";
import { resolveVoiceLocale } from "./languages.ts";
import { BrowserVoiceService } from "./BrowserVoiceService.ts";
import type {
  VoiceDebugEvent,
  VoiceError,
  VoiceInfo,
  VoiceListenCallbacks,
  VoiceService,
  VoiceSpeakCallbacks,
  VoiceSpeakOptions,
} from "./VoiceService.ts";

const SILENCE_MS = 550;
const MAX_PHRASE_MS = 8_000;
const IDLE_RECORDER_MS = 6_000;
const SPEECH_THRESHOLD = 0.012;

/**
 * Captures complete spoken phrases with MediaRecorder and transcribes them on the
 * configured Gemini API. This avoids depending on browser-vendor SpeechRecognition.
 */
export class GeminiAudioVoiceService implements VoiceService {
  private readonly speech = new BrowserVoiceService();
  private callbacks: VoiceListenCallbacks | null = null;
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private recorderChunks: BlobPart[] = [];
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private sampleFrameId: number | null = null;
  private isListening = false;
  private locale = "en-US";
  private segmentStartedAt = 0;
  private firstSpeechAt = 0;
  private lastSpeechAt = 0;
  private speechFrames = 0;
  private segmentHasSpeech = false;
  private smoothedLevel = 0;
  private processingQueue = Promise.resolve();
  private onDebug: ((entry: VoiceDebugEvent) => void) | null = null;

  isSupported(): boolean {
    return (
      typeof window !== "undefined" &&
      typeof MediaRecorder !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      Boolean(window.AudioContext)
    );
  }

  setDebugListener(listener: ((entry: VoiceDebugEvent) => void) | null): void {
    this.onDebug = listener;
    this.speech.setDebugListener(listener);
  }

  private log(event: string, detail?: string): void {
    this.onDebug?.({ timestamp: new Date().toLocaleTimeString(), event, detail });
  }

  startListening(lang: string, callbacks: VoiceListenCallbacks): boolean {
    if (this.isListening) return false;
    if (!this.isSupported()) {
      callbacks.onError({
        code: "unsupported",
        message: "This browser cannot record voice for transcription.",
        fix: "Open NoteBloom in Chrome or Edge and allow microphone access.",
      });
      callbacks.onEnd();
      return false;
    }

    this.isListening = true;
    this.callbacks = callbacks;
    this.locale = resolveVoiceLocale(lang);
    this.processingQueue = Promise.resolve();
    void this.openMicrophone();
    return true;
  }

  private async openMicrophone(): Promise<void> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (!this.isListening) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.stream = stream;
      this.audioContext = new window.AudioContext();
      if (this.audioContext.state === "suspended") await this.audioContext.resume();
      const source = this.audioContext.createMediaStreamSource(stream);
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.35;
      source.connect(this.analyser);
      this.callbacks?.onAudioReady?.();
      this.startSegment();
      this.monitorAudio();
      this.log("capture:ready", this.locale);
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "audio-capture";
      this.fail({
        code: name === "NotAllowedError" || name === "SecurityError" ? "not-allowed" : "audio-capture",
        message:
          name === "NotAllowedError" || name === "SecurityError"
            ? "Microphone access was blocked."
            : "NoteBloom could not open the microphone.",
        fix: "Allow microphone access for localhost in your browser settings, then press Start again.",
      });
    }
  }

  private chooseMimeType(): string | undefined {
    const candidates = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"];
    return candidates.find((mime) => MediaRecorder.isTypeSupported(mime));
  }

  private startSegment(): void {
    if (!this.isListening || !this.stream) return;
    try {
      const mimeType = this.chooseMimeType();
      this.recorder = mimeType
        ? new MediaRecorder(this.stream, { mimeType })
        : new MediaRecorder(this.stream);
      this.recorderChunks = [];
      this.segmentStartedAt = performance.now();
      this.firstSpeechAt = 0;
      this.lastSpeechAt = 0;
      this.speechFrames = 0;
      this.segmentHasSpeech = false;
      this.recorder.ondataavailable = (event) => {
        if (event.data.size > 0) this.recorderChunks.push(event.data);
      };
      this.recorder.onerror = () => this.fail({
        code: "audio-capture",
        message: "Microphone recording stopped unexpectedly.",
        fix: "Check that another app has not taken control of the microphone.",
      });
      const recorder = this.recorder;
      this.recorder.onstop = () => this.segmentStopped(recorder.mimeType || mimeType || "audio/webm");
      this.recorder.start();
    } catch (error) {
      this.fail({
        code: "audio-capture",
        message: error instanceof Error ? error.message : "Could not start microphone recording.",
      });
    }
  }

  private monitorAudio(): void {
    const analyser = this.analyser;
    if (!analyser || !this.isListening) return;
    const samples = new Uint8Array(analyser.fftSize);
    const sample = () => {
      if (!this.isListening || !this.analyser) return;
      this.analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (const value of samples) {
        const normalized = (value - 128) / 128;
        sum += normalized * normalized;
      }
      const rms = Math.sqrt(sum / samples.length);
      const target = rms < 0.009 ? 0 : Math.min(1, (rms - 0.009) * 8);
      this.smoothedLevel += (target - this.smoothedLevel) * (target > this.smoothedLevel ? 0.25 : 0.12);
      this.callbacks?.onAudioLevel?.(this.smoothedLevel);

      const now = performance.now();
      if (rms > SPEECH_THRESHOLD) {
        this.speechFrames += 1;
        if (this.speechFrames >= 2) {
          if (!this.segmentHasSpeech) this.firstSpeechAt = now;
          this.segmentHasSpeech = true;
          this.lastSpeechAt = now;
        }
      } else {
        this.speechFrames = 0;
      }

      if (
        this.segmentHasSpeech &&
        (now - this.lastSpeechAt >= SILENCE_MS ||
          now - this.firstSpeechAt >= MAX_PHRASE_MS)
      ) {
        this.stopSegment();
      } else if (!this.segmentHasSpeech && now - this.segmentStartedAt >= IDLE_RECORDER_MS) {
        this.stopSegment();
      }
      this.sampleFrameId = window.requestAnimationFrame(sample);
    };
    this.sampleFrameId = window.requestAnimationFrame(sample);
  }

  private stopSegment(): void {
    if (this.recorder?.state === "recording") this.recorder.stop();
  }

  private segmentStopped(mimeType: string): void {
    const chunks = this.recorderChunks;
    const hasSpeech = this.segmentHasSpeech;
    const blob = new Blob(chunks, { type: mimeType.split(";")[0] });
    const callbacks = this.callbacks;
    this.recorder = null;
    this.recorderChunks = [];
    this.segmentHasSpeech = false;

    // MediaRecorder can produce valid, very short utterances below 1 KB.
    // Dropping those made short commands and the final phrase on Pause vanish.
    if (hasSpeech && blob.size > 0 && callbacks) {
      this.processingQueue = this.processingQueue
        .then(() => this.transcribe(blob, callbacks))
        .catch((error: unknown) => {
          if (this.callbacks === callbacks) {
            const message = error instanceof Error ? error.message : "Audio transcription failed.";
            // A temporary model/API failure must not tear down the live mic.
            // Keep recording so the next phrase can be transcribed normally.
            this.log("transcription:error", message);
            callbacks.onInterim("");
            callbacks.onError({
              code: "network",
              message,
              fix: "NoteBloom is still listening. Please repeat that phrase in a moment.",
            });
          }
        });
    }

    if (this.isListening) {
      this.startSegment();
    } else {
      this.cleanupCapture();
      callbacks?.onEnd();
    }
  }

  private async transcribe(blob: Blob, callbacks: VoiceListenCallbacks): Promise<void> {
    if (this.callbacks === callbacks) callbacks.onInterim("Transcribing speech…");
    const mimeType = blob.type.startsWith("audio/mp4")
      ? "audio/mp4"
      : blob.type.startsWith("audio/ogg")
        ? "audio/ogg"
        : blob.type.startsWith("audio/wav")
          ? "audio/wav"
          : "audio/webm";
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    }
    const response = await fetch(`${API_BASE_URL}/agents/notebloom/voice-transcribe`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
      },
      body: JSON.stringify({ audio_base64: btoa(binary), mime_type: mimeType, language: this.locale.slice(0, 2) }),
    });
    const result = (await response.json().catch(() => ({}))) as { transcript?: string; detail?: string };
    if (!response.ok) throw new Error(result.detail || `Transcription failed (${response.status}).`);
    const transcript = result.transcript?.trim();
    if (transcript && this.callbacks === callbacks) {
      this.log("transcription:final", transcript);
      callbacks.onInterim(transcript);
      callbacks.onFinal(transcript);
    } else if (this.callbacks === callbacks) {
      callbacks.onInterim("");
    }
  }

  private fail(error: VoiceError): void {
    const callbacks = this.callbacks;
    this.isListening = false;
    this.cleanupCapture();
    this.callbacks = null;
    callbacks?.onError(error);
    callbacks?.onEnd();
  }

  private cleanupCapture(): void {
    if (this.sampleFrameId !== null) {
      window.cancelAnimationFrame(this.sampleFrameId);
      this.sampleFrameId = null;
    }
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.analyser = null;
    if (this.audioContext) void this.audioContext.close().catch(() => {});
    this.audioContext = null;
  }

  stopListening(): void {
    if (!this.isListening) return;
    this.isListening = false;
    this.log("capture:stopped");
    if (this.recorder?.state === "recording") {
      this.stopSegment();
    } else {
      const callbacks = this.callbacks;
      this.cleanupCapture();
      this.callbacks = null;
      callbacks?.onEnd();
    }
  }

  speak(text: string, lang: string, callbacks?: VoiceSpeakCallbacks, options?: VoiceSpeakOptions): void {
    this.speech.speak(text, lang, callbacks, options);
  }

  stopSpeaking(): void {
    this.speech.stopSpeaking();
  }

  getVoices(lang?: string): VoiceInfo[] {
    return this.speech.getVoices(lang);
  }
}
