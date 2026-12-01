import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { nextGreetingSeed, pickAgentGreeting } from "../lib/agentGreetings";
import type { AgentSummary } from "../lib/auth";
import type { ChatMessage } from "../lib/chat";
import {
  parseGlobalVoiceCommand,
  type PendingAgentHandoff,
  type VoiceCommandAction,
} from "../lib/voiceCommandRouter";
import {
  getVoiceServiceForAgent,
  hasUserTapped,
  markUserTapped,
  parseTranslatorOutput,
  resolveVoiceLocale,
  startMicIntensityMeter,
  stripTranslationCommandWrappers,
  translateWithoutGeminiApi,
  type VoiceLangCode,
} from "../voice";
import { FLUENCIA_LANGUAGES, FluenciaTranslatorBar } from "./FluenciaTranslatorBar";
import { Orb, type OrbState } from "./Orb";

interface FluenciaWorkspaceProps {
  agent: AgentSummary;
  userName?: string | null;
  onVoiceCommand?: (action: VoiceCommandAction) => void;
  pendingHandoff?: PendingAgentHandoff | null;
  onConsumeHandoff?: () => void;
}

interface TranslationPair {
  id: string;
  sourceText: string;
  sourceLang: VoiceLangCode;
  targetLang: VoiceLangCode;
  customTargetName: string;
  targetLabel: string;
  translation: string;
  pronunciation: string | null;
  rawReply: string;
  timestamp: string;
}

const STARTER_PHRASES = [
  "Hello, how are you?",
  "Thank you very much",
  "Where is the station?",
  "Good morning!",
] as const;

const BUILTIN_LANG_ALIASES: Array<{ code: VoiceLangCode; re: RegExp }> = [
  { code: "kn", re: /\b(?:kannada|ಕನ್ನಡ)\b/i },
  { code: "hi", re: /\b(?:hindi|हिन्दी|हिंदी)\b/i },
  { code: "mr", re: /\b(?:marathi|मराठी)\b/i },
  { code: "en", re: /\b(?:english)\b/i },
];

function extractFirstName(fullName?: string | null): string | null {
  if (!fullName) return null;
  const first = fullName.trim().split(/\s+/)[0];
  return first || null;
}

function getLanguageDisplay(code: VoiceLangCode, customName?: string): string {
  if (customName && customName.trim()) {
    return customName.trim();
  }
  return FLUENCIA_LANGUAGES.find((item) => item.code === code)?.label ?? "English";
}

function matchCustomLanguageName(name: string): {
  code?: VoiceLangCode;
  customName?: string;
} {
  const clean = name.trim().replace(/[.?!,]+$/g, "");
  if (!clean) return {};
  for (const item of BUILTIN_LANG_ALIASES) {
    if (item.re.test(clean)) {
      return { code: item.code };
    }
  }
  return { customName: clean.charAt(0).toUpperCase() + clean.slice(1) };
}

function mapCustomSpeechLocale(customName: string, fallbackCode: VoiceLangCode): string {
  const lower = customName.trim().toLowerCase();
  if (/spanish|español/.test(lower)) return "es-ES";
  if (/french|français/.test(lower)) return "fr-FR";
  if (/german|deutsch/.test(lower)) return "de-DE";
  if (/italian/.test(lower)) return "it-IT";
  if (/portuguese/.test(lower)) return "pt-BR";
  if (/japanese/.test(lower)) return "ja-JP";
  if (/korean/.test(lower)) return "ko-KR";
  if (/chinese|mandarin/.test(lower)) return "zh-CN";
  if (/arabic/.test(lower)) return "ar-SA";
  if (/tamil/.test(lower)) return "ta-IN";
  if (/telugu/.test(lower)) return "te-IN";
  if (/malayalam/.test(lower)) return "ml-IN";
  if (/bengali/.test(lower)) return "bn-IN";
  if (/gujarati/.test(lower)) return "gu-IN";
  if (/punjabi/.test(lower)) return "pa-IN";
  return resolveVoiceLocale(fallbackCode);
}

/**
 * Fluencia live voice translator workspace matching Ticksy's clean 2-column layout:
 * - Compact hero banner + 3 status stat cards
 * - Single Orb in the left continuous voice control card
 * - FluenciaTranslatorBar + live Voice Translation Bridge & recent translated cards on the right
 */
export function FluenciaWorkspace({
  agent,
  userName,
  onVoiceCommand,
  pendingHandoff,
  onConsumeHandoff,
}: FluenciaWorkspaceProps) {
  const firstName = extractFirstName(userName);
  const [greetingSeed] = useState(() => nextGreetingSeed("translator"));

  const [sourceLang, setSourceLang] = useState<VoiceLangCode>("en");
  const [targetLang, setTargetLang] = useState<VoiceLangCode>("kn");
  const [customTargetName, setCustomTargetName] = useState("");
  const [quickInput, setQuickInput] = useState("");
  const [liveTranscript, setLiveTranscript] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [voiceLevel, setVoiceLevel] = useState(0);

  const [entries, setEntries] = useState<TranslationPair[]>([]);
  const [copiedPairId, setCopiedPairId] = useState<string | null>(null);

  const service = useMemo(() => getVoiceServiceForAgent("translator"), []);

  const mountedRef = useRef(true);
  const activeListeningRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const mutedRef = useRef(false);
  const sourceLangRef = useRef<VoiceLangCode>(sourceLang);
  const targetLangRef = useRef<VoiceLangCode>(targetLang);
  const customTargetRef = useRef(customTargetName);
  const entriesRef = useRef<TranslationPair[]>(entries);
  const stopMeterRef = useRef<(() => void) | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);
  const listenRef = useRef<() => void>(() => {});
  const onVoiceCommandRef = useRef(onVoiceCommand);

  sourceLangRef.current = sourceLang;
  targetLangRef.current = targetLang;
  customTargetRef.current = customTargetName;
  entriesRef.current = entries;
  onVoiceCommandRef.current = onVoiceCommand;

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const stopMeter = useCallback(() => {
    if (stopMeterRef.current) {
      stopMeterRef.current();
      stopMeterRef.current = null;
    }
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
      pulseTimerRef.current = null;
    }
    setVoiceLevel(0);
  }, []);

  const scheduleContinuousRestart = useCallback(() => {
    clearRestartTimer();
    if (!activeListeningRef.current || isSpeakingRef.current || !mountedRef.current) {
      return;
    }
    restartTimerRef.current = window.setTimeout(() => {
      restartTimerRef.current = null;
      if (activeListeningRef.current && !isSpeakingRef.current && mountedRef.current) {
        listenRef.current();
      }
    }, 150);
  }, [clearRestartTimer]);

  const speakPhrase = useCallback(
    (text: string, localeOrCode: string, thenListen: boolean) => {
      clearRestartTimer();
      stopMeter();
      service.stopListening();
      setIsListening(false);

      if (mutedRef.current || !text.trim()) {
        isSpeakingRef.current = false;
        setIsSpeaking(false);
        if (thenListen && activeListeningRef.current && mountedRef.current) {
          scheduleContinuousRestart();
        }
        return;
      }

      isSpeakingRef.current = true;
      setIsSpeaking(true);
      const locale = localeOrCode.includes("-")
        ? localeOrCode
        : resolveVoiceLocale(localeOrCode as VoiceLangCode);

      service.speak(
        text,
        locale,
        {
          onStart: () => {
            isSpeakingRef.current = true;
            setIsSpeaking(true);
          },
          onEnd: () => {
            isSpeakingRef.current = false;
            setIsSpeaking(false);
            if (thenListen && activeListeningRef.current && mountedRef.current) {
              scheduleContinuousRestart();
            }
          },
          onError: () => {
            isSpeakingRef.current = false;
            setIsSpeaking(false);
            if (thenListen && activeListeningRef.current && mountedRef.current) {
              scheduleContinuousRestart();
            }
          },
          onNoVoice: () => {
            isSpeakingRef.current = false;
            setIsSpeaking(false);
            if (thenListen && activeListeningRef.current && mountedRef.current) {
              scheduleContinuousRestart();
            }
          },
        },
        {
          rate: agent.voice?.rate ?? 1.05,
          pitch: agent.voice?.pitch ?? 1.02,
          preferredVoice: agent.voice?.preferredVoice,
        },
      );
    },
    [
      agent.voice?.pitch,
      agent.voice?.preferredVoice,
      agent.voice?.rate,
      clearRestartTimer,
      scheduleContinuousRestart,
      service,
      stopMeter,
    ],
  );

  const runTranslation = useCallback(
    async (
      rawPhrase: string,
      overrideSource?: VoiceLangCode,
      overrideTarget?: VoiceLangCode,
      overrideCustom?: string,
    ) => {
      const cleaned = stripTranslationCommandWrappers(rawPhrase) || rawPhrase.trim();
      if (!cleaned) return;

      const src = overrideSource ?? sourceLangRef.current;
      const tgt = overrideTarget ?? targetLangRef.current;
      const custom = overrideCustom !== undefined ? overrideCustom : customTargetRef.current;
      const targetLabel = getLanguageDisplay(tgt, custom);

      setIsTranslating(true);
      setErrorMessage("");
      setStatusMessage(`Translating to ${targetLabel}...`);

      try {
        const result = await translateWithoutGeminiApi(cleaned, src, tgt, custom);
        if (!mountedRef.current) return;

        const parsed = parseTranslatorOutput(result.formattedReply);
        const translatedText = parsed.translation || result.translated || cleaned;
        const pair: TranslationPair = {
          id: `fl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          sourceText: cleaned,
          sourceLang: src,
          targetLang: tgt,
          customTargetName: custom,
          targetLabel,
          translation: translatedText,
          pronunciation: parsed.pronunciation ?? result.pronunciation ?? null,
          rawReply: result.formattedReply,
          timestamp: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        };

        setEntries((prev) => [pair, ...prev]);
        setLiveTranscript("");
        setStatusMessage(`Translated to ${targetLabel}.`);

        const speechLocale = custom.trim()
          ? mapCustomSpeechLocale(custom, "en")
          : resolveVoiceLocale(tgt);

        speakPhrase(translatedText, speechLocale, true);
      } catch (err) {
        if (!mountedRef.current) return;
        setErrorMessage(
          err instanceof Error ? err.message : "Could not translate that phrase.",
        );
        scheduleContinuousRestart();
      } finally {
        if (mountedRef.current) {
          setIsTranslating(false);
        }
      }
    },
    [scheduleContinuousRestart, speakPhrase],
  );

  const handleSwapLanguages = useCallback(() => {
    if (customTargetRef.current.trim()) {
      const prevSrc = getLanguageDisplay(sourceLangRef.current);
      setStatusMessage(`Keep speaking ${prevSrc} -> ${customTargetRef.current.trim()}, or clear the custom box to swap.`);
      return;
    }
    const prevSrc = sourceLangRef.current;
    const prevTgt = targetLangRef.current;
    setSourceLang(prevTgt);
    setTargetLang(prevSrc);
    sourceLangRef.current = prevTgt;
    targetLangRef.current = prevSrc;
    const srcName = getLanguageDisplay(prevTgt);
    const tgtName = getLanguageDisplay(prevSrc);
    setStatusMessage(`Swapped: speaking ${srcName}, translating to ${tgtName}.`);
    speakPhrase(`Swapped to ${srcName} to ${tgtName}.`, "en", true);
  }, [speakPhrase]);

  const processSpokenInput = useCallback(
    (spokenText: string) => {
      const trimmed = spokenText.trim();
      if (!trimmed) {
        scheduleContinuousRestart();
        return;
      }

      // 1. Stop / pause voice commands
      if (
        /^(?:fluencia\s+|fluentia\s+)?(?:stop|pause|quiet|be quiet|stop listening|mute)\b/i.test(
          trimmed,
        )
      ) {
        activeListeningRef.current = false;
        setIsListening(false);
        setLiveTranscript("");
        setStatusMessage("Live listening paused. Tap Start live voice anytime.");
        service.stopListening();
        service.stopSpeaking();
        stopMeter();
        return;
      }

      // 2. Global voice navigation / theme / explicit multi-agent translation commands
      const globalCmd = parseGlobalVoiceCommand(trimmed, "translator");
      if (globalCmd) {
        if (globalCmd.type === "open_home" || globalCmd.type === "set_theme") {
          if (globalCmd.spokenConfirmation) {
            speakPhrase(globalCmd.spokenConfirmation, "en", false);
          }
          onVoiceCommandRef.current?.(globalCmd);
          return;
        }
        if (globalCmd.type === "open_agent" && globalCmd.agentId !== "translator") {
          if (globalCmd.spokenConfirmation && !globalCmd.forwardText) {
            speakPhrase(globalCmd.spokenConfirmation, "en", false);
          }
          onVoiceCommandRef.current?.(globalCmd);
          return;
        }
        if (globalCmd.type === "open_agent" && globalCmd.agentId === "translator") {
          const nextSrc = globalCmd.sourceLang ?? sourceLangRef.current;
          const nextTgt = globalCmd.targetLang ?? targetLangRef.current;
          const nextCustom = globalCmd.customTargetName ?? "";
          setSourceLang(nextSrc);
          setTargetLang(nextTgt);
          setCustomTargetName(nextCustom);
          sourceLangRef.current = nextSrc;
          targetLangRef.current = nextTgt;
          customTargetRef.current = nextCustom;

          if (globalCmd.forwardText) {
            void runTranslation(globalCmd.forwardText, nextSrc, nextTgt, nextCustom);
            return;
          }
          const confirm = `Translating from ${getLanguageDisplay(nextSrc)} to ${getLanguageDisplay(nextTgt, nextCustom)}.`;
          setStatusMessage(confirm);
          speakPhrase(confirm, "en", true);
          return;
        }
      }

      // 3. In-studio swap / replay / language switch commands
      if (/^(?:please\s+)?(?:swap|flip|reverse)(?:\s+the)?\s+languages?\b/i.test(trimmed)) {
        handleSwapLanguages();
        return;
      }

      if (/^(?:repeat|say that again|speak again)\b/i.test(trimmed)) {
        const latest = entriesRef.current[0];
        if (latest) {
          const loc = latest.customTargetName
            ? mapCustomSpeechLocale(latest.customTargetName, "en")
            : resolveVoiceLocale(latest.targetLang);
          speakPhrase(latest.translation, loc, true);
        } else {
          speakPhrase("Speak or type any phrase first so I can repeat it.", "en", true);
        }
        return;
      }

      const switchTargetMatch = trimmed.match(
        /^(?:fluencia\s+|fluentia\s+)?(?:switch|change|set)(?:\s+target(?:\s+language)?)?\s+to\s+([a-z\s]{2,28})$/i,
      );
      if (switchTargetMatch?.[1]) {
        const matched = matchCustomLanguageName(switchTargetMatch[1]);
        if (matched.code) {
          setCustomTargetName("");
          setTargetLang(matched.code);
          customTargetRef.current = "";
          targetLangRef.current = matched.code;
          const label = getLanguageDisplay(matched.code);
          setStatusMessage(`Target language switched to ${label}.`);
          speakPhrase(`Now translating to ${label}.`, "en", true);
          return;
        }
        if (matched.customName) {
          setCustomTargetName(matched.customName);
          customTargetRef.current = matched.customName;
          setStatusMessage(`Target language set to ${matched.customName}.`);
          speakPhrase(`Now translating to ${matched.customName}.`, "en", true);
          return;
        }
      }

      const switchSourceMatch = trimmed.match(
        /^(?:fluencia\s+|fluentia\s+)?(?:speak|listen)\s+in\s+([a-z\s]{2,20})$/i,
      );
      if (switchSourceMatch?.[1]) {
        const matched = matchCustomLanguageName(switchSourceMatch[1]);
        if (matched.code) {
          setSourceLang(matched.code);
          sourceLangRef.current = matched.code;
          const label = getLanguageDisplay(matched.code);
          setStatusMessage(`Listening for ${label}.`);
          speakPhrase(`Listening in ${label}.`, matched.code, true);
          return;
        }
      }

      // 4. Default: live speech translation!
      void runTranslation(trimmed);
    },
    [handleSwapLanguages, runTranslation, scheduleContinuousRestart, service, speakPhrase, stopMeter],
  );

  const stopVoice = useCallback(() => {
    activeListeningRef.current = false;
    isSpeakingRef.current = false;
    clearRestartTimer();
    stopMeter();
    service.stopListening();
    service.stopSpeaking();
    setIsListening(false);
    setIsSpeaking(false);
  }, [clearRestartTimer, service, stopMeter]);

  const listen = useCallback(() => {
    if (!activeListeningRef.current || isSpeakingRef.current || !mountedRef.current) {
      return;
    }
    if (!service.isSupported()) {
      setErrorMessage(
        "Live microphone voice needs Chrome or Edge. You can still type phrases to translate anytime.",
      );
      activeListeningRef.current = false;
      setIsListening(false);
      return;
    }

    setErrorMessage("");
    setIsListening(true);

    const started = service.startListening(sourceLangRef.current, {
      onAudioReady: () => {
        if (!stopMeterRef.current && activeListeningRef.current && mountedRef.current) {
          stopMeterRef.current = startMicIntensityMeter((lvl) => {
            if (mountedRef.current) {
              setVoiceLevel(lvl);
            }
          });
        }
      },
      onInterim: (text) => {
        setLiveTranscript(text);
        setVoiceLevel((prev) => Math.max(prev, 0.45));
        if (pulseTimerRef.current !== null) {
          window.clearTimeout(pulseTimerRef.current);
        }
        pulseTimerRef.current = window.setTimeout(() => {
          if (mountedRef.current) {
            setVoiceLevel((prev) => (prev > 0.35 ? 0.14 : prev));
          }
        }, 380);
      },
      onFinal: (text) => {
        const finalText = text.trim();
        setLiveTranscript(finalText);
        if (!mountedRef.current || !activeListeningRef.current) return;
        processSpokenInput(finalText);
      },
      onEnd: () => {
        setIsListening(false);
        stopMeter();
        if (activeListeningRef.current && !isSpeakingRef.current && mountedRef.current) {
          scheduleContinuousRestart();
        }
      },
      onError: (voiceErr) => {
        setIsListening(false);
        stopMeter();
        if (
          voiceErr.code === "not-allowed" ||
          voiceErr.code === "service-not-allowed" ||
          voiceErr.code === "insecure-context"
        ) {
          setErrorMessage(voiceErr.message);
          activeListeningRef.current = false;
          return;
        }
        if (activeListeningRef.current && !isSpeakingRef.current && mountedRef.current) {
          scheduleContinuousRestart();
        }
      },
    });

    if (!started) {
      setIsListening(false);
      stopMeter();
    }
  }, [processSpokenInput, scheduleContinuousRestart, service, stopMeter]);

  listenRef.current = listen;

  const startVoice = useCallback(() => {
    markUserTapped();
    setErrorMessage("");
    activeListeningRef.current = true;
    isSpeakingRef.current = false;
    service.stopSpeaking();
    setIsSpeaking(false);
    listenRef.current();
  }, [service]);

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setIsMuted(next);
    if (next) {
      service.stopSpeaking();
      isSpeakingRef.current = false;
      setIsSpeaking(false);
      if (activeListeningRef.current && mountedRef.current) {
        scheduleContinuousRestart();
      }
    }
  }, [scheduleContinuousRestart, service]);

  // Greet the user aloud when entering Fluencia and start live continuous listening
  useEffect(() => {
    mountedRef.current = true;
    const greeting = pickAgentGreeting(
      "translator",
      firstName,
      agent.name,
      "en",
      greetingSeed,
    );
    setStatusMessage(greeting);

    activeListeningRef.current = true;
    if (hasUserTapped()) {
      speakPhrase(`${greeting} Ready to translate whenever you speak.`, "en", true);
    } else {
      listenRef.current();
      const onFirstInteraction = () => {
        markUserTapped();
        if (mountedRef.current && !isSpeakingRef.current && entriesRef.current.length === 0) {
          speakPhrase(greeting, "en", true);
        }
        window.removeEventListener("pointerdown", onFirstInteraction, true);
      };
      window.addEventListener("pointerdown", onFirstInteraction, {
        capture: true,
        once: true,
      });
    }

    return () => {
      mountedRef.current = false;
      activeListeningRef.current = false;
      isSpeakingRef.current = false;
      clearRestartTimer();
      stopMeter();
      service.stopListening();
      service.stopSpeaking();
      setIsListening(false);
      setIsSpeaking(false);
    };
  }, [
    agent.name,
    clearRestartTimer,
    firstName,
    greetingSeed,
    service,
    speakPhrase,
    stopMeter,
  ]);

  // Restart recognition if source language changes while active
  useEffect(() => {
    if (activeListeningRef.current && !isSpeakingRef.current) {
      service.stopListening();
      scheduleContinuousRestart();
    }
  }, [scheduleContinuousRestart, service, sourceLang]);

  // Apply voice handoffs passed from Home / Ticksy / NoteBloom
  useEffect(() => {
    if (!pendingHandoff || pendingHandoff.targetAgentId !== "translator") {
      return;
    }
    const nextSrc = pendingHandoff.sourceLang ?? sourceLangRef.current;
    const nextTgt = pendingHandoff.targetLang ?? targetLangRef.current;
    const nextCustom = pendingHandoff.customTargetName ?? "";
    if (pendingHandoff.sourceLang) {
      setSourceLang(nextSrc);
      sourceLangRef.current = nextSrc;
    }
    if (pendingHandoff.targetLang) {
      setTargetLang(nextTgt);
      targetLangRef.current = nextTgt;
    }
    if (pendingHandoff.customTargetName !== undefined) {
      setCustomTargetName(nextCustom);
      customTargetRef.current = nextCustom;
    }
    if (pendingHandoff.forwardText) {
      void runTranslation(pendingHandoff.forwardText, nextSrc, nextTgt, nextCustom);
    }
    onConsumeHandoff?.();
  }, [onConsumeHandoff, pendingHandoff, runTranslation]);

  // Build ChatMessage array expected by FluenciaTranslatorBar
  const barMessages: ChatMessage[] = useMemo(() => {
    const latest = entries[0];
    if (!latest) return [];
    return [
      { id: `${latest.id}-u`, role: "user", content: latest.sourceText },
      { id: `${latest.id}-a`, role: "assistant", content: latest.rawReply },
    ];
  }, [entries]);

  async function handleCopyPair(text: string, id: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPairId(id);
      window.setTimeout(() => setCopiedPairId(null), 1600);
    } catch {
      // Ignore clipboard failures.
    }
  }

  function handleQuickSubmit() {
    const text = quickInput.trim();
    if (!text) return;
    markUserTapped();
    setQuickInput("");
    processSpokenInput(text);
  }

  const orbState: OrbState = isSpeaking
    ? "speaking"
    : isTranslating
      ? "thinking"
      : isListening
        ? "listening"
        : "idle";
  const orbIntensity = isSpeaking
    ? Math.max(voiceLevel, 0.72)
    : isListening
      ? Math.max(voiceLevel, 0.34)
      : 0.12;

  const sourceDisplayName = getLanguageDisplay(sourceLang);
  const targetDisplayName = getLanguageDisplay(targetLang, customTargetName);

  return (
    <div className="fl-planner" data-kit="fluencia-workspace">
      {/* Compact Top Hero Banner (no duplicate Orb — matches NoteBloom/Ticksy) */}
      <section className="fl-embedded-hero">
        <div>
          <span className="fl-eyebrow">VOICE TRANSLATOR · LIVE MODE</span>
          <h1>{agent.name}</h1>
          <p className="fl-tagline">
            Speak naturally in {sourceDisplayName} — {agent.name} translates in real time to{" "}
            {targetDisplayName} and speaks it back aloud.
          </p>
        </div>
      </section>

      {/* 3 Translation Stat Cards */}
      <section className="fl-stats">
        <article className="fl-stat-card">
          <span className="fl-stat-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <line x1="12" x2="12" y1="19" y2="22" />
            </svg>
          </span>
          <div>
            <span className="fl-stat-label">SPEAKING IN</span>
            <strong>{sourceDisplayName}</strong>
            <small>continuous voice input</small>
          </div>
        </article>

        <article className="fl-stat-card fl-stat-accent">
          <span className="fl-stat-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
              <path d="m17 2 4 4-4 4" />
              <path d="M3 6h18" />
              <path d="m7 22-4-4 4-4" />
              <path d="M21 18H3" />
            </svg>
          </span>
          <div>
            <span className="fl-stat-label">TRANSLATING TO</span>
            <strong>{targetDisplayName}</strong>
            <small>auto-spoken output</small>
          </div>
        </article>

        <article className="fl-stat-card">
          <span className="fl-stat-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
              <circle cx="12" cy="12" r="9" />
              <path d="M3 12h18" />
              <path d="M12 3a15 15 0 0 1 0 18" />
              <path d="M12 3a15 15 0 0 0 0 18" />
            </svg>
          </span>
          <div>
            <span className="fl-stat-label">TRANSLATED</span>
            <strong>{entries.length}</strong>
            <small>phrases this session</small>
          </div>
        </article>
      </section>

      {errorMessage && (
        <div className="fl-error" role="alert">
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Ticksy 2-column grid: Left Voice Card (ONLY 1 Orb) + Right Translation Studio */}
      <section className="fl-workspace-grid">
        <aside className="fl-voice-panel" aria-label="Fluencia voice controls">
          <div className="fl-voice-hero">
            {/* THE ONLY ORB ON THE PAGE */}
            <Orb size="md" state={orbState} intensity={orbIntensity} />
            <div className="fl-voice-hero-copy">
              <span className="fl-live-pill">
                <span className="fl-status-dot" aria-hidden="true" />
                {isSpeaking
                  ? "Speaking translation..."
                  : isTranslating
                    ? "Translating phrase..."
                    : isListening
                      ? "Live listening (always on)"
                      : "Live voice ready"}
              </span>
              <h2>Hello, {firstName || "there"}!</h2>
              <p>{statusMessage || agent.greeting}</p>
            </div>
          </div>

          <div className="fl-transcript-box">
            <span>LIVE TRANSLATOR TRANSCRIPT</span>
            <p>
              {liveTranscript.trim()
                ? liveTranscript
                : `Speak in ${sourceDisplayName} or say "Switch to Hindi" or "Fluencia take me to Woicely".`}
            </p>
          </div>

          <div className="fl-voice-actions">
            <button
              type="button"
              className="fl-primary-voice-btn"
              onClick={isListening ? stopVoice : startVoice}
            >
              {isListening ? "Stop live voice" : "Start live voice"}
            </button>

            <button
              type="button"
              className="fl-secondary-voice-btn"
              onClick={toggleMute}
            >
              {isMuted ? "Unmute" : "Mute voice & sound"}
            </button>
          </div>

          <form
            className="fl-quick-input"
            onSubmit={(e) => {
              e.preventDefault();
              handleQuickSubmit();
            }}
          >
            <input
              aria-label="Type phrase to translate"
              value={quickInput}
              onChange={(e) => setQuickInput(e.target.value)}
              placeholder={`Type in ${sourceDisplayName} to translate...`}
            />
            <button type="submit" disabled={!quickInput.trim() || isTranslating}>
              {isTranslating ? "..." : "Translate"}
            </button>
          </form>

          <p className="fl-voice-hints">
            Voice commands: &ldquo;Swap languages&rdquo;, &ldquo;Switch to Spanish&rdquo;, &ldquo;Repeat&rdquo;, or &ldquo;Fluencia take me to Woicely&rdquo;.
          </p>
        </aside>

        {/* RIGHT COLUMN: Live Translator Selector + Voice Translation Bridge */}
        <section className="fl-board" aria-label="Voice Translation Studio">
          <div className="fl-board-top">
            <div>
              <span className="fl-eyebrow">VOICE TRANSLATOR STUDIO</span>
              <h2>{sourceDisplayName} to {targetDisplayName}</h2>
            </div>

            {entries.length > 0 && (
              <button
                type="button"
                className="fl-clear-btn"
                onClick={() => setEntries([])}
              >
                Clear log
              </button>
            )}
          </div>

          <FluenciaTranslatorBar
            sourceLang={sourceLang}
            targetLang={targetLang}
            customTargetName={customTargetName}
            liveText={liveTranscript || quickInput}
            isListening={isListening}
            isStreaming={isTranslating}
            messages={barMessages}
            onChangeSourceLang={(lang) => setSourceLang(lang)}
            onChangeTargetLang={(lang) => setTargetLang(lang)}
            onChangeCustomTargetName={(val) => setCustomTargetName(val)}
            onSwapLanguages={handleSwapLanguages}
            onSpeakText={(text, langCode) => {
              markUserTapped();
              const locale = customTargetName.trim()
                ? mapCustomSpeechLocale(customTargetName, "en")
                : langCode || resolveVoiceLocale(targetLang);
              speakPhrase(text, locale, true);
            }}
          />

          {/* Visual Voice Translator Bridge & Phrase Log (analogous to Ticksy notepad / NoteBloom book) */}
          <div className="fl-bridge-card">
            <div className="fl-bridge-wave-row">
              <span className="fl-lang-badge">{sourceDisplayName}</span>
              <div
                className={`fl-wave-bars ${
                  isListening || isSpeaking || isTranslating ? "active" : ""
                }`}
                aria-hidden="true"
              >
                <span />
                <span />
                <span />
                <span />
                <span />
                <span />
                <span />
              </div>
              <span className="fl-lang-badge fl-lang-badge-target">{targetDisplayName}</span>
            </div>

            {entries.length === 0 ? (
              <div className="fl-empty-phrases">
                <p>Tap any phrase below or speak into your mic for an instant translation:</p>
                <div className="fl-starter-chips">
                  {STARTER_PHRASES.map((phrase) => (
                    <button
                      key={phrase}
                      type="button"
                      disabled={isTranslating}
                      onClick={() => {
                        markUserTapped();
                        void runTranslation(phrase);
                      }}
                    >
                      “{phrase}”
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <ul className="fl-history-list">
                {entries.map((item) => (
                  <li key={item.id} className="fl-history-item">
                    <div className="fl-history-top">
                      <span className="fl-history-pair">
                        {getLanguageDisplay(item.sourceLang)} to {item.targetLabel}
                      </span>
                      <span className="fl-history-time">{item.timestamp}</span>
                    </div>
                    <p className="fl-history-source">{item.sourceText}</p>
                    <p className="fl-history-target">{item.translation}</p>
                    {item.pronunciation && (
                      <p className="fl-history-pron">Say: {item.pronunciation}</p>
                    )}
                    <div className="fl-history-actions">
                      <button
                        type="button"
                        onClick={() => {
                          markUserTapped();
                          const loc = item.customTargetName
                            ? mapCustomSpeechLocale(item.customTargetName, "en")
                            : resolveVoiceLocale(item.targetLang);
                          speakPhrase(item.translation, loc, true);
                        }}
                      >
                        Speak
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyPair(item.translation, item.id)}
                      >
                        {copiedPairId === item.id ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </section>
    </div>
  );
}
