import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AgentVoiceConfig } from "../lib/auth";
import {
  getVoiceLanguageLabel,
  getVoiceServiceForAgent,
  isMicrophoneSecureOrigin,
  loadAutoListen,
  loadSavedVoiceLang,
  loadVoiceMuted,
  loadVoiceRate,
  saveAutoListen,
  saveVoiceLang,
  saveVoiceMuted,
  saveVoiceRate,
  startMicIntensityMeter,
  type MicMeterStatus,
  type VoiceError,
  type VoiceLangCode,
  type VoiceService,
  type VoiceSpeed,
} from "../voice";

interface UseAgentVoiceOptions {
  agentId: string;
  manifestLanguages?: string[];
  voiceConfig?: AgentVoiceConfig | null;
  /** Optional language override for TTS replies (e.g. Fluencia target translation language). */
  replyVoiceLang?: string | null;
  isStreaming: boolean;
  /** Disable auto-listen follow-up when a tap-only pending confirmation card is awaiting input. */
  hasPendingConfirmation?: boolean;
  onInterimTranscript: (text: string) => void;
  onFinalTranscript: (text: string) => void;
  voiceService?: VoiceService;
}

const NO_SOUND_TIMEOUT_MS = 1500;

/**
 * Stateful hook connecting the UI cleanly to per-agent or default VoiceService:
 * manages mic recording, live AnalyserNode intensity, "Sound is not being heard"
 * detection, rapid auto-send, faster streaming TTS with per-agent voice traits,
 * and hands-free Auto-listen.
 */
export function useAgentVoice({
  agentId,
  manifestLanguages,
  voiceConfig,
  replyVoiceLang,
  isStreaming,
  hasPendingConfirmation = false,
  onInterimTranscript,
  onFinalTranscript,
  voiceService: customService,
}: UseAgentVoiceOptions) {
  const voiceService = useMemo(
    () => customService ?? getVoiceServiceForAgent(agentId),
    [customService, agentId],
  );
  const voiceSupported = useMemo(() => voiceService.isSupported(), [voiceService]);
  const isSecureOrigin = useMemo(() => isMicrophoneSecureOrigin(), []);

  const [voiceLang, setVoiceLang] = useState<VoiceLangCode>(() =>
    loadSavedVoiceLang(agentId, manifestLanguages),
  );
  const [isMuted, setIsMuted] = useState<boolean>(() => loadVoiceMuted());
  const [autoListen, setAutoListen] = useState<boolean>(() => loadAutoListen());
  const [voiceRate, setVoiceRate] = useState<VoiceSpeed>(() => loadVoiceRate());
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceLevel, setVoiceLevel] = useState(0);
  const [noSoundHeard, setNoSoundHeard] = useState(false);
  const [voiceError, setVoiceError] = useState<VoiceError | null>(null);
  const [noVoiceHint, setNoVoiceHint] = useState<string | null>(null);

  const warnedNoVoiceLangsRef = useRef<Set<string>>(new Set());
  const stopMeterRef = useRef<(() => void) | null>(null);
  const meterFallbackTimerRef = useRef<number | null>(null);
  const autoListenTimerRef = useRef<number | null>(null);
  const noSoundTimerRef = useRef<number | null>(null);
  const heardAudioRef = useRef(false);

  const isMutedRef = useRef(isMuted);
  const autoListenRef = useRef(autoListen);
  const voiceRateRef = useRef(voiceRate);
  const userChangedRateRef = useRef(false);
  const voiceConfigRef = useRef(voiceConfig);
  voiceConfigRef.current = voiceConfig;
  const voiceLangRef = useRef(voiceLang);
  const replyVoiceLangRef = useRef(replyVoiceLang);
  replyVoiceLangRef.current = replyVoiceLang;
  const isListeningRef = useRef(isListening);
  const isStreamingRef = useRef(isStreaming);
  const hasPendingConfirmRef = useRef(hasPendingConfirmation);

  const clearNoSoundTimer = useCallback(() => {
    if (noSoundTimerRef.current !== null) {
      window.clearTimeout(noSoundTimerRef.current);
      noSoundTimerRef.current = null;
    }
  }, []);

  const clearAutoListenTimer = useCallback(() => {
    if (autoListenTimerRef.current !== null) {
      window.clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
  }, []);

  const stopIntensityMeter = useCallback(() => {
    clearNoSoundTimer();
    if (meterFallbackTimerRef.current !== null) {
      window.clearTimeout(meterFallbackTimerRef.current);
      meterFallbackTimerRef.current = null;
    }
    if (stopMeterRef.current) {
      stopMeterRef.current();
      stopMeterRef.current = null;
    }
    setVoiceLevel(0);
    setNoSoundHeard(false);
  }, [clearNoSoundTimer]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    autoListenRef.current = autoListen;
  }, [autoListen]);

  useEffect(() => {
    voiceRateRef.current = voiceRate;
  }, [voiceRate]);

  useEffect(() => {
    voiceLangRef.current = voiceLang;
  }, [voiceLang]);

  useEffect(() => {
    isListeningRef.current = isListening;
  }, [isListening]);

  useEffect(() => {
    isStreamingRef.current = isStreaming;
  }, [isStreaming]);

  useEffect(() => {
    hasPendingConfirmRef.current = hasPendingConfirmation;
  }, [hasPendingConfirmation]);

  // Reset per-agent language selection and stop active voice I/O when switching agents.
  useEffect(() => {
    clearAutoListenTimer();
    stopIntensityMeter();
    voiceService.stopListening();
    voiceService.stopSpeaking();
    setIsListening(false);
    setIsSpeaking(false);
    setVoiceError(null);
    setNoVoiceHint(null);
    setVoiceLang(loadSavedVoiceLang(agentId, manifestLanguages));
  }, [
    agentId,
    clearAutoListenTimer,
    manifestLanguages,
    stopIntensityMeter,
    voiceService,
  ]);

  // Clean up listeners, timers, and release getUserMedia stream when leaving the page.
  useEffect(() => {
    return () => {
      clearAutoListenTimer();
      stopIntensityMeter();
      voiceService.stopListening();
      voiceService.stopSpeaking();
    };
  }, [clearAutoListenTimer, stopIntensityMeter, voiceService]);

  const selectVoiceLang = useCallback(
    (nextLang: VoiceLangCode) => {
      setVoiceLang(nextLang);
      saveVoiceLang(agentId, nextLang);
      setNoVoiceHint(null);
    },
    [agentId],
  );

  const toggleAutoListen = useCallback(() => {
    setAutoListen((prev) => {
      const next = !prev;
      saveAutoListen(next);
      if (!next) {
        clearAutoListenTimer();
      }
      return next;
    });
  }, [clearAutoListenTimer]);

  const selectVoiceRate = useCallback((nextRate: VoiceSpeed) => {
    userChangedRateRef.current = true;
    setVoiceRate(nextRate);
    saveVoiceRate(nextRate);
  }, []);

  const interruptSpeech = useCallback(() => {
    clearAutoListenTimer();
    voiceService.stopSpeaking();
    setIsSpeaking(false);
  }, [clearAutoListenTimer, voiceService]);

  const toggleMute = useCallback(() => {
    clearAutoListenTimer();
    setIsMuted((prev) => {
      const next = !prev;
      saveVoiceMuted(next);
      if (next) {
        voiceService.stopSpeaking();
        setIsSpeaking(false);
      }
      return next;
    });
  }, [clearAutoListenTimer, voiceService]);

  const stopListening = useCallback(() => {
    clearAutoListenTimer();
    stopIntensityMeter();
    voiceService.stopListening();
    setIsListening(false);
  }, [clearAutoListenTimer, stopIntensityMeter, voiceService]);

  const armNoSoundCheck = useCallback(() => {
    clearNoSoundTimer();
    heardAudioRef.current = false;
    noSoundTimerRef.current = window.setTimeout(() => {
      noSoundTimerRef.current = null;
      if (isListeningRef.current && !heardAudioRef.current) {
        setNoSoundHeard(true);
      }
    }, NO_SOUND_TIMEOUT_MS);
  }, [clearNoSoundTimer]);

  const beginMicMeterAfterAudioReady = useCallback(() => {
    if (stopMeterRef.current || !isListeningRef.current) {
      return;
    }
    if (meterFallbackTimerRef.current !== null) {
      window.clearTimeout(meterFallbackTimerRef.current);
      meterFallbackTimerRef.current = null;
    }
    stopMeterRef.current = startMicIntensityMeter(
      (lvl) => {
        setVoiceLevel(lvl);
        if (lvl >= 0.03) {
          heardAudioRef.current = true;
          setNoSoundHeard(false);
          clearNoSoundTimer();
        }
      },
      (status: MicMeterStatus) => {
        if (status === "denied" || status === "unavailable") {
          setNoSoundHeard(true);
        }
      },
    );
  }, [clearNoSoundTimer]);

  const startListening = useCallback(() => {
    if (isStreamingRef.current || isListeningRef.current) {
      return;
    }

    clearAutoListenTimer();
    setVoiceError(null);
    setNoVoiceHint(null);
    setNoSoundHeard(false);

    // Tapping mic interrupts assistant speech first before starting recognition.
    voiceService.stopSpeaking();
    setIsSpeaking(false);

    if (!voiceSupported) {
      return;
    }

    const started = voiceService.startListening(voiceLangRef.current, {
      onAudioReady: () => {
        // Start AnalyserNode AFTER SpeechRecognition locks the OS microphone
        // so Windows audio drivers never glitch or drop initial speech frames.
        beginMicMeterAfterAudioReady();
      },
      onInterim: (text) => {
        heardAudioRef.current = true;
        setNoSoundHeard(false);
        clearNoSoundTimer();
        onInterimTranscript(text);
        setVoiceLevel((prev) => (prev < 0.35 ? 0.42 : prev));
      },
      onFinal: (text) => {
        stopIntensityMeter();
        setIsListening(false);
        onFinalTranscript(text);
      },
      onError: (err) => {
        clearAutoListenTimer();
        stopIntensityMeter();
        setIsListening(false);
        setVoiceError(err);
      },
      onEnd: () => {
        stopIntensityMeter();
        setIsListening(false);
      },
    });

    if (started) {
      isListeningRef.current = true;
      setIsListening(true);
      armNoSoundCheck();
      meterFallbackTimerRef.current = window.setTimeout(() => {
        meterFallbackTimerRef.current = null;
        beginMicMeterAfterAudioReady();
      }, 350);
    }
  }, [
    armNoSoundCheck,
    beginMicMeterAfterAudioReady,
    clearAutoListenTimer,
    clearNoSoundTimer,
    onFinalTranscript,
    onInterimTranscript,
    stopIntensityMeter,
    voiceService,
    voiceSupported,
  ]);

  const toggleListening = useCallback(() => {
    if (isListeningRef.current) {
      stopListening();
      return;
    }
    startListening();
  }, [startListening, stopListening]);

  const scheduleAutoListenIfReady = useCallback(() => {
    clearAutoListenTimer();
    if (
      !voiceSupported ||
      !autoListenRef.current ||
      isMutedRef.current ||
      isListeningRef.current ||
      isStreamingRef.current ||
      hasPendingConfirmRef.current
    ) {
      return;
    }
    autoListenTimerRef.current = window.setTimeout(() => {
      autoListenTimerRef.current = null;
      if (
        autoListenRef.current &&
        !isMutedRef.current &&
        !isListeningRef.current &&
        !isStreamingRef.current &&
        !hasPendingConfirmRef.current
      ) {
        startListening();
      }
    }, 240);
  }, [clearAutoListenTimer, startListening, voiceSupported]);

  const buildSpeakCallbacks = useCallback(
    (activeLang: VoiceLangCode) => ({
      onStart: () => {
        setIsSpeaking(true);
      },
      onEnd: (interrupted?: boolean) => {
        setIsSpeaking(false);
        if (!interrupted) {
          scheduleAutoListenIfReady();
        }
      },
      onError: () => {
        setIsSpeaking(false);
      },
      onNoVoice: (locale: string) => {
        setIsSpeaking(false);
        if (!warnedNoVoiceLangsRef.current.has(locale)) {
          warnedNoVoiceLangsRef.current.add(locale);
          const label = getVoiceLanguageLabel(activeLang);
          setNoVoiceHint(
            `This device has no installed voice for ${label} (${locale}). For natural Kannada, Hindi, or Marathi voice playback on Windows, open in Microsoft Edge or install the ${label} voice pack.`,
          );
        }
      },
    }),
    [scheduleAutoListenIfReady],
  );

  const speakReply = useCallback(
    (text: string, overrideLang?: string) => {
      if (isMutedRef.current || !text.trim()) {
        return;
      }
      if (isListeningRef.current) {
        stopIntensityMeter();
        voiceService.stopListening();
        setIsListening(false);
      }
      const activeLang = (overrideLang ?? replyVoiceLangRef.current ?? voiceLangRef.current) as VoiceLangCode;
      const agentVoice = voiceConfigRef.current;
      const effectiveRate = userChangedRateRef.current
        ? voiceRateRef.current
        : (agentVoice?.rate ?? voiceRateRef.current);
      voiceService.speak(text, activeLang, buildSpeakCallbacks(activeLang), {
        rate: effectiveRate,
        pitch: agentVoice?.pitch,
        preferredVoice: agentVoice?.preferredVoice,
      });
    },
    [buildSpeakCallbacks, stopIntensityMeter, voiceService],
  );

  const speakStreamSentence = useCallback(
    (sentence: string, isFirstChunk: boolean) => {
      if (isMutedRef.current || !sentence.trim()) {
        return;
      }
      if (isListeningRef.current) {
        stopIntensityMeter();
        voiceService.stopListening();
        setIsListening(false);
      }
      const activeLang = (replyVoiceLangRef.current ?? voiceLangRef.current) as VoiceLangCode;
      const agentVoice = voiceConfigRef.current;
      const effectiveRate = userChangedRateRef.current
        ? voiceRateRef.current
        : (agentVoice?.rate ?? voiceRateRef.current);
      voiceService.speak(
        sentence,
        activeLang,
        buildSpeakCallbacks(activeLang),
        {
          append: !isFirstChunk,
          rate: effectiveRate,
          pitch: agentVoice?.pitch,
          preferredVoice: agentVoice?.preferredVoice,
        },
      );
    },
    [buildSpeakCallbacks, stopIntensityMeter, voiceService],
  );

  const dismissVoiceError = useCallback(() => setVoiceError(null), []);
  const dismissNoVoiceHint = useCallback(() => setNoVoiceHint(null), []);

  return {
    voiceSupported,
    isSecureOrigin,
    voiceLang,
    selectVoiceLang,
    isMuted,
    toggleMute,
    autoListen,
    toggleAutoListen,
    voiceRate,
    selectVoiceRate,
    isListening,
    isSpeaking,
    voiceLevel,
    noSoundHeard,
    voiceError,
    noVoiceHint,
    toggleListening,
    startListening,
    stopListening,
    speakReply,
    speakStreamSentence,
    interruptSpeech,
    dismissVoiceError,
    dismissNoVoiceHint,
  };
}
