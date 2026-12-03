import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { nextGreetingSeed, pickAgentGreeting } from "../lib/agentGreetings";
import { API_BASE_URL, getToken, type AgentSummary } from "../lib/auth";
import {
  AUTO_DETECT_CODE,
  detectLanguageFromText,
  findFluenciaLanguage,
  getFluenciaLanguageName,
  getFluenciaSpeechLocale,
} from "../lib/fluenciaLanguages";
import {
  loadDownloadedPackageCodes,
  loadSimulatedOffline,
  OFFLINE_PACKAGE_CATALOG,
  saveDownloadedPackageCodes,
  saveSimulatedOffline,
  translateUniversalText,
} from "../lib/fluenciaOffline";
import {
  applyGlossaryTerms,
  applyStyleAndToneLocally,
  buildExpertSegments,
  computeTrackChangesDiff,
  findTranslationMemoryMatch,
  loadFluenciaCustomization,
  localAlternativeSuggestions,
  localDeepLWritePolish,
  localRephraseVariants,
  localShortenText,
  saveFluenciaCustomization,
  type ExpertSegment,
  type FluenciaCustomizationState,
} from "../lib/fluenciaTools";
import {
  parseGlobalVoiceCommand,
  type PendingAgentHandoff,
  type VoiceCommandAction,
} from "../lib/voiceCommandRouter";
import {
  getVoiceServiceForAgent,
  hasUserTapped,
  markUserTapped,
  startMicIntensityMeter,
  stripTranslationCommandWrappers,
  type VoiceLangCode,
} from "../voice";
import { FluenciaLanguagePicker } from "./FluenciaLanguagePicker";
import {
  CaptureInputModal,
  CustomizationPopover,
  DownloadPackagesModal,
  EditingToolsPopover,
  HistoryDrawerModal,
  IntegrateAppsModal,
  type CaptureModalKind,
  type TranslationHistoryItem,
} from "./FluenciaModals";
import { Orb, type OrbState } from "./Orb";

interface FluenciaWorkspaceProps {
  agent: AgentSummary;
  userName?: string | null;
  onVoiceCommand?: (action: VoiceCommandAction) => void;
  pendingHandoff?: PendingAgentHandoff | null;
  onConsumeHandoff?: () => void;
}

const HISTORY_STORAGE_KEY = "woicely.fluencia.history.v1";
const RECENT_LANGS_STORAGE_KEY = "woicely.fluencia.recent_langs.v1";

function extractFirstName(fullName?: string | null): string | null {
  if (!fullName) return null;
  const first = fullName.trim().split(/\s+/)[0];
  return first || null;
}

function toCoreVoiceLang(code: string): VoiceLangCode {
  if (code === "kn" || code === "hi" || code === "mr" || code === "en") return code;
  return "en";
}

function loadHistory(): TranslationHistoryItem[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TranslationHistoryItem[]) : [];
  } catch {
    return [];
  }
}

function saveHistory(items: TranslationHistoryItem[]): void {
  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(items.slice(0, 80)));
  } catch {
    // Ignore storage limits.
  }
}

function loadRecentLangs(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_LANGS_STORAGE_KEY);
    if (!raw) return ["en", "es", "fr", "hi", "kn"];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : ["en", "es", "fr", "hi", "kn"];
  } catch {
    return ["en", "es", "fr", "hi", "kn"];
  }
}

function saveRecentLangs(codes: string[]): void {
  try {
    window.localStorage.setItem(RECENT_LANGS_STORAGE_KEY, JSON.stringify(codes.slice(0, 8)));
  } catch {
    // Ignore storage limits.
  }
}

/**
 * Fluencia split-pane Voice & Document Translator workspace matching the sketched wireframe:
 * - Top row: compact Voice card (Orb, Stop/Mute, Type/Insert/Capture + Send), 4 Capture tiles
 *   (Camera/Gallery, Video, Document, Website), History & Download packages
 * - Center rounded split-pane canvas with Editing tools (6) & Customization (7) triggers
 * - Bottom bar: Select language (Detect language + 249 languages), waveform & swap, English target, Integrate with apps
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

  const [sourceCode, setSourceCode] = useState<string>(AUTO_DETECT_CODE);
  const [targetCode, setTargetCode] = useState<string>("en");
  const [recentLangs, setRecentLangs] = useState<string[]>(() => loadRecentLangs());
  const [detectedSourceCode, setDetectedSourceCode] = useState<string | null>(null);
  const [detectedSourceName, setDetectedSourceName] = useState<string | null>(null);

  const [sourceText, setSourceText] = useState("");
  const [translatedText, setTranslatedText] = useState("");
  const [originalBeforeEdit, setOriginalBeforeEdit] = useState("");
  const [pronunciation, setPronunciation] = useState<string | null>(null);
  const [engineBadge, setEngineBadge] = useState<string>("");
  const [tmMatched, setTmMatched] = useState(false);

  const [quickInput, setQuickInput] = useState("");
  const [liveTranscript, setLiveTranscript] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [voiceLevel, setVoiceLevel] = useState(0);

  const [customization, setCustomization] = useState<FluenciaCustomizationState>(() =>
    loadFluenciaCustomization(),
  );
  const [history, setHistory] = useState<TranslationHistoryItem[]>(() => loadHistory());
  const [downloadedCodes, setDownloadedCodes] = useState<string[]>(() =>
    loadDownloadedPackageCodes(),
  );
  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(() => loadSimulatedOffline());
  const [isBrowserOnline, setIsBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );

  // Popovers & Modals
  const [openDrawer, setOpenDrawer] = useState<"editing" | "customization" | null>(null);
  const [captureModal, setCaptureModal] = useState<CaptureModalKind>(null);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showPackagesModal, setShowPackagesModal] = useState(false);
  const [showIntegrateModal, setShowIntegrateModal] = useState(false);

  // Editing tool interactive state
  const [activeEditTool, setActiveEditTool] = useState<string | null>(null);
  const [editingBusy, setEditingBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [trackChangesActive, setTrackChangesActive] = useState(false);
  const [expertEditorActive, setExpertEditorActive] = useState(false);
  const [expertSegments, setExpertSegments] = useState<ExpertSegment[]>([]);
  const [copiedResult, setCopiedResult] = useState(false);
  const [muteToast, setMuteToast] = useState<{ id: number; title: string; detail: string } | null>(null);

  const service = useMemo(() => getVoiceServiceForAgent("translator"), []);

  const mountedRef = useRef(true);
  const activeListeningRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const mutedRef = useRef(false);
  const shownOutputMuteNoticeRef = useRef(false);
  const shownMicMuteNoticeRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);
  const sourceCodeRef = useRef(sourceCode);
  const targetCodeRef = useRef(targetCode);
  const detectedCodeRef = useRef(detectedSourceCode);
  const sourceTextRef = useRef(sourceText);
  const translatedTextRef = useRef(translatedText);
  const customizationRef = useRef(customization);
  const downloadedRef = useRef(downloadedCodes);
  const offlineRef = useRef(simulatedOffline || !isBrowserOnline);
  const stopMeterRef = useRef<(() => void) | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);
  const translateDebounceRef = useRef<number | null>(null);
  const consecutiveVoiceErrorRef = useRef(0);
  const listenRef = useRef<() => void>(() => {});
  const onVoiceCommandRef = useRef(onVoiceCommand);

  sourceCodeRef.current = sourceCode;
  targetCodeRef.current = targetCode;
  detectedCodeRef.current = detectedSourceCode;
  sourceTextRef.current = sourceText;
  translatedTextRef.current = translatedText;
  customizationRef.current = customization;
  downloadedRef.current = downloadedCodes;
  offlineRef.current = simulatedOffline || !isBrowserOnline;
  onVoiceCommandRef.current = onVoiceCommand;

  const isOfflineNow = simulatedOffline || !isBrowserOnline;

  useEffect(() => {
    const onOnline = () => setIsBrowserOnline(true);
    const onOffline = () => setIsBrowserOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const recordRecentLanguage = useCallback((code: string) => {
    if (!code || code === AUTO_DETECT_CODE) return;
    setRecentLangs((prev) => {
      const next = [code, ...prev.filter((c) => c !== code)].slice(0, 8);
      saveRecentLangs(next);
      return next;
    });
  }, []);

  const updateCustomizationState = useCallback((next: FluenciaCustomizationState) => {
    setCustomization(next);
    customizationRef.current = next;
    saveFluenciaCustomization(next);
  }, []);

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const triggerFirstTimeMuteToast = useCallback((kind: "output" | "mic") => {
    if (kind === "output") {
      if (shownOutputMuteNoticeRef.current) return;
      shownOutputMuteNoticeRef.current = true;
    } else {
      if (shownMicMuteNoticeRef.current) return;
      shownMicMuteNoticeRef.current = true;
    }
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    const payload =
      kind === "output"
        ? {
            id: Date.now(),
            title: "Voice is on mute",
            detail: "Tap Unmute to hear translated phrases spoken aloud.",
          }
        : {
            id: Date.now(),
            title: "Are you saying something? Your mic is on mute",
            detail: "Tap Start live voice or Unmute to speak with Fluencia.",
          };
    setMuteToast(payload);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      if (mountedRef.current) {
        setMuteToast((prev) => (prev?.id === payload.id ? null : prev));
      }
    }, 5000);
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
        : getFluenciaSpeechLocale(localeOrCode);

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

  const callBackendAssist = useCallback(
    async (
      mode: "translate" | "write" | "rephrase" | "shorten" | "alternatives",
      text: string,
      srcName: string,
      tgtName: string,
    ): Promise<{
      engine: string;
      detected_language?: string | null;
      result?: string;
      pronunciation?: string | null;
      alternatives?: string[];
    } | null> => {
      if (offlineRef.current) return null;
      const token = getToken();
      if (!token) return null;
      const cfg = customizationRef.current;
      try {
        const res = await fetch(`${API_BASE_URL}/agents/translator/assist`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            mode,
            text,
            source_lang: srcName,
            target_lang: tgtName,
            formality: cfg.formality,
            writing_style: cfg.writingStyle,
            tone: cfg.tone,
            style_rules: cfg.styleRules,
            glossary: cfg.glossary
              .filter((g) => g.enabled)
              .map((g) => ({ source_term: g.sourceTerm, target_term: g.targetTerm })),
          }),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as {
          engine: string;
          detected_language?: string | null;
          result?: string;
          pronunciation?: string | null;
          alternatives?: string[];
        };
        return data.engine === "gemini" ? data : null;
      } catch {
        return null;
      }
    },
    [],
  );

  const runTranslation = useCallback(
    async (
      rawPhrase: string,
      options?: {
        overrideSource?: string;
        overrideTarget?: string;
        speakResult?: boolean;
        saveToHistory?: boolean;
      },
    ) => {
      const cleaned = stripTranslationCommandWrappers(rawPhrase) || rawPhrase.trim();
      if (!cleaned) {
        setTranslatedText("");
        setPronunciation(null);
        setTmMatched(false);
        return;
      }

      const src = options?.overrideSource ?? sourceCodeRef.current;
      const tgt = options?.overrideTarget ?? targetCodeRef.current;
      const cfg = customizationRef.current;

      // Live local detection inside Select language immediately while typing/speaking
      if (src === AUTO_DETECT_CODE) {
        const quickDetect = detectLanguageFromText(cleaned);
        if (quickDetect) {
          setDetectedSourceCode(quickDetect.code);
          setDetectedSourceName(quickDetect.name);
        }
      } else {
        setDetectedSourceCode(null);
        setDetectedSourceName(null);
      }

      // Check Translation Memory for exact approved match
      const tmHit = findTranslationMemoryMatch(cleaned, src, tgt, cfg.translationMemory);
      if (tmHit) {
        const styledTm = applyGlossaryTerms(cleaned, tmHit.targetText, cfg.glossary);
        setTranslatedText(styledTm);
        setOriginalBeforeEdit(styledTm);
        setTmMatched(true);
        setEngineBadge("Translation Memory");
        setStatusMessage("Reused approved Translation Memory match.");
        if (options?.speakResult) {
          speakPhrase(styledTm, tgt, true);
        }
        return;
      }

      setTmMatched(false);
      setIsTranslating(true);
      setErrorMessage("");

      const targetName = getFluenciaLanguageName(tgt);
      const srcName = src === AUTO_DETECT_CODE ? "auto" : getFluenciaLanguageName(src);

      try {
        let finalTranslation = "";
        let finalPronunciation: string | null = null;
        let detectedCode: string | null = null;
        let detectedName: string | null = null;
        let usedEngine = "online";

        // Try Gemini assist first when user has customized style/formality/tone/glossary & online
        const hasCustomTuning =
          cfg.formality !== "auto" ||
          cfg.writingStyle !== "standard" ||
          cfg.tone !== "neutral" ||
          cfg.glossary.some((g) => g.enabled);

        if (hasCustomTuning && !offlineRef.current) {
          const geminiRes = await callBackendAssist("translate", cleaned, srcName, targetName);
          if (geminiRes?.result) {
            finalTranslation = geminiRes.result;
            finalPronunciation = geminiRes.pronunciation ?? null;
            if (geminiRes.detected_language) {
              const matched = findFluenciaLanguage(geminiRes.detected_language);
              detectedCode = matched?.code ?? null;
              detectedName = matched?.name ?? geminiRes.detected_language;
            }
            usedEngine = "gemini";
          }
        }

        if (!finalTranslation) {
          const universal = await translateUniversalText(cleaned, src, tgt, {
            downloadedCodes: downloadedRef.current,
            offlineOnly: offlineRef.current,
          });
          finalTranslation = universal.translated;
          finalPronunciation = universal.pronunciation;
          detectedCode = universal.detectedSourceCode;
          detectedName = universal.detectedSourceName;
          usedEngine = universal.engine;
        }

        if (!mountedRef.current) return;

        // Post-apply active Glossary + offline style/tone polish when target is English or universal formatting
        finalTranslation = applyGlossaryTerms(cleaned, finalTranslation, cfg.glossary);
        if (tgt === "en") {
          finalTranslation = applyStyleAndToneLocally(finalTranslation, cfg);
        }

        if (src === AUTO_DETECT_CODE && detectedName) {
          setDetectedSourceCode(detectedCode);
          setDetectedSourceName(detectedName);
        }

        setTranslatedText(finalTranslation);
        setOriginalBeforeEdit(finalTranslation);
        setPronunciation(finalPronunciation);
        setExpertSegments(buildExpertSegments(cleaned, finalTranslation));
        setEngineBadge(
          usedEngine === "offline_pack" || usedEngine === "cache"
            ? "Offline Pack"
            : usedEngine === "word_fallback"
              ? "Wi-Fi Off"
              : usedEngine === "gemini"
                ? "Gemini Studio"
                : "Live",
        );
        setStatusMessage(`Translated to ${targetName}.`);

        if (options?.saveToHistory !== false && usedEngine !== "word_fallback") {
          const entry: TranslationHistoryItem = {
            id: `flh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            sourceText: cleaned,
            translatedText: finalTranslation,
            sourceCode: detectedCode ?? src,
            sourceLabel: detectedName ?? getFluenciaLanguageName(src),
            targetCode: tgt,
            targetLabel: targetName,
            pronunciation: finalPronunciation,
            engine: usedEngine,
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          };
          setHistory((prev) => {
            const deduped = prev.filter(
              (h) => !(h.sourceText === entry.sourceText && h.targetCode === entry.targetCode),
            );
            const next = [entry, ...deduped].slice(0, 80);
            saveHistory(next);
            return next;
          });
        }

        if (options?.speakResult) {
          if (mutedRef.current) {
            triggerFirstTimeMuteToast("output");
          } else {
            speakPhrase(finalTranslation, tgt, activeListeningRef.current);
          }
        }
      } catch (err) {
        if (!mountedRef.current) return;
        setErrorMessage(
          err instanceof Error ? err.message : "Could not translate that phrase right now.",
        );
      } finally {
        if (mountedRef.current) {
          setIsTranslating(false);
        }
      }
    },
    [callBackendAssist, speakPhrase],
  );

  // Instant source text change + debounced auto-detect & translation
  const handleSourceTextChange = useCallback(
    (nextText: string, immediate = false) => {
      setSourceText(nextText);
      sourceTextRef.current = nextText;
      setSuggestions([]);
      setTrackChangesActive(false);

      if (translateDebounceRef.current !== null) {
        window.clearTimeout(translateDebounceRef.current);
        translateDebounceRef.current = null;
      }

      if (!nextText.trim()) {
        setTranslatedText("");
        setPronunciation(null);
        setDetectedSourceCode(null);
        setDetectedSourceName(null);
        return;
      }

      if (sourceCodeRef.current === AUTO_DETECT_CODE) {
        const quick = detectLanguageFromText(nextText);
        if (quick) {
          setDetectedSourceCode(quick.code);
          setDetectedSourceName(quick.name);
        }
      }

      if (immediate) {
        markUserTapped();
        if (!activeListeningRef.current) {
          triggerFirstTimeMuteToast("mic");
        }
        void runTranslation(nextText, { speakResult: true, saveToHistory: true });
      } else {
        translateDebounceRef.current = window.setTimeout(() => {
          translateDebounceRef.current = null;
          markUserTapped();
          void runTranslation(nextText, { speakResult: true, saveToHistory: false });
        }, 680);
      }
    },
    [runTranslation, triggerFirstTimeMuteToast],
  );

  const handleSwapLanguages = useCallback(() => {
    const resolvedSource =
      sourceCodeRef.current === AUTO_DETECT_CODE
        ? detectedCodeRef.current ?? "en"
        : sourceCodeRef.current;
    const prevTarget = targetCodeRef.current;

    setSourceCode(prevTarget);
    setTargetCode(resolvedSource);
    sourceCodeRef.current = prevTarget;
    targetCodeRef.current = resolvedSource;
    setDetectedSourceCode(null);
    setDetectedSourceName(null);
    recordRecentLanguage(prevTarget);
    recordRecentLanguage(resolvedSource);

    const nextSrcText = translatedTextRef.current.trim();
    if (nextSrcText) {
      setSourceText(nextSrcText);
      sourceTextRef.current = nextSrcText;
      void runTranslation(nextSrcText, {
        overrideSource: prevTarget,
        overrideTarget: resolvedSource,
        speakResult: false,
      });
    }
    setStatusMessage(
      `Swapped: ${getFluenciaLanguageName(prevTarget)} to ${getFluenciaLanguageName(resolvedSource)}.`,
    );
  }, [recordRecentLanguage, runTranslation]);

  const processSpokenInput = useCallback(
    (spokenText: string) => {
      const trimmed = spokenText.trim();
      if (!trimmed) {
        scheduleContinuousRestart();
        return;
      }

      if (/^(?:fluencia\s+|fluentia\s+)?(?:stop|pause|quiet|be quiet|stop listening|mute)\b/i.test(trimmed)) {
        activeListeningRef.current = false;
        setIsListening(false);
        setLiveTranscript("");
        setStatusMessage("Live listening paused. Tap Start live voice anytime.");
        service.stopListening();
        service.stopSpeaking();
        stopMeter();
        return;
      }

      const globalCmd = parseGlobalVoiceCommand(trimmed, "translator");
      if (globalCmd) {
        if (globalCmd.type === "open_home" || globalCmd.type === "set_theme") {
          if (globalCmd.spokenConfirmation) speakPhrase(globalCmd.spokenConfirmation, "en", false);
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
          const nextSrc = globalCmd.sourceLang ?? sourceCodeRef.current;
          const nextTgt =
            (globalCmd.customTargetName && findFluenciaLanguage(globalCmd.customTargetName)?.code) ??
            globalCmd.targetLang ??
            targetCodeRef.current;
          setSourceCode(nextSrc);
          setTargetCode(nextTgt);
          sourceCodeRef.current = nextSrc;
          targetCodeRef.current = nextTgt;
          if (globalCmd.forwardText) {
            setSourceText(globalCmd.forwardText);
            void runTranslation(globalCmd.forwardText, {
              overrideSource: nextSrc,
              overrideTarget: nextTgt,
              speakResult: true,
            });
            return;
          }
          const confirm = `Translating from ${getFluenciaLanguageName(nextSrc)} to ${getFluenciaLanguageName(nextTgt)}.`;
          setStatusMessage(confirm);
          speakPhrase(confirm, "en", true);
          return;
        }
      }

      if (/^(?:please\s+)?(?:swap|flip|reverse)(?:\s+the)?\s+languages?\b/i.test(trimmed)) {
        handleSwapLanguages();
        return;
      }

      if (/^(?:repeat|say that again|speak again)\b/i.test(trimmed)) {
        if (translatedTextRef.current.trim()) {
          speakPhrase(translatedTextRef.current, targetCodeRef.current, true);
        } else {
          speakPhrase("Speak or enter any phrase first so I can repeat it.", "en", true);
        }
        return;
      }

      const switchTargetMatch = trimmed.match(
        /^(?:fluencia\s+|fluentia\s+)?(?:switch|change|set)(?:\s+target(?:\s+language)?)?\s+to\s+([a-z\s()-]{2,36})$/i,
      );
      if (switchTargetMatch?.[1]) {
        const matched = findFluenciaLanguage(switchTargetMatch[1]);
        if (matched) {
          setTargetCode(matched.code);
          targetCodeRef.current = matched.code;
          recordRecentLanguage(matched.code);
          setStatusMessage(`Target language switched to ${matched.name}.`);
          speakPhrase(`Now translating to ${matched.name}.`, "en", true);
          if (sourceTextRef.current.trim()) {
            void runTranslation(sourceTextRef.current, { overrideTarget: matched.code });
          }
          return;
        }
      }

      const switchSourceMatch = trimmed.match(
        /^(?:fluencia\s+|fluentia\s+)?(?:speak|listen)\s+in\s+([a-z\s()-]{2,36})$/i,
      );
      if (switchSourceMatch?.[1]) {
        if (/detect|auto/i.test(switchSourceMatch[1])) {
          setSourceCode(AUTO_DETECT_CODE);
          sourceCodeRef.current = AUTO_DETECT_CODE;
          setStatusMessage("Source set to Detect language.");
          speakPhrase("Detect language enabled.", "en", true);
          return;
        }
        const matched = findFluenciaLanguage(switchSourceMatch[1]);
        if (matched) {
          setSourceCode(matched.code);
          sourceCodeRef.current = matched.code;
          recordRecentLanguage(matched.code);
          setStatusMessage(`Listening in ${matched.name}.`);
          speakPhrase(`Listening in ${matched.name}.`, matched.code, true);
          return;
        }
      }

      setSourceText(trimmed);
      sourceTextRef.current = trimmed;
      void runTranslation(trimmed, { speakResult: true, saveToHistory: true });
    },
    [
      handleSwapLanguages,
      recordRecentLanguage,
      runTranslation,
      scheduleContinuousRestart,
      service,
      speakPhrase,
      stopMeter,
    ],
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
    if (!activeListeningRef.current || isSpeakingRef.current || !mountedRef.current) return;
    if (!service.isSupported()) {
      setErrorMessage(
        "Live microphone voice needs Chrome or Edge. You can still type, paste, or capture text anytime.",
      );
      activeListeningRef.current = false;
      setIsListening(false);
      return;
    }

    setErrorMessage("");
    setIsListening(true);

    const recognitionLang = toCoreVoiceLang(
      sourceCodeRef.current === AUTO_DETECT_CODE
        ? detectedCodeRef.current ?? "en"
        : sourceCodeRef.current,
    );

    const started = service.startListening(recognitionLang, {
      onAudioReady: () => {
        if (!stopMeterRef.current && activeListeningRef.current && mountedRef.current) {
          stopMeterRef.current = startMicIntensityMeter((lvl) => {
            if (mountedRef.current) setVoiceLevel(lvl);
          });
        }
      },
      onInterim: (text) => {
        consecutiveVoiceErrorRef.current = 0;
        setLiveTranscript(text);
        if (text.trim()) {
          if (mutedRef.current) {
            triggerFirstTimeMuteToast("mic");
          }
          handleSourceTextChange(text, false);
        }
        setVoiceLevel((prev) => Math.max(prev, 0.45));
        if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
        pulseTimerRef.current = window.setTimeout(() => {
          if (mountedRef.current) setVoiceLevel((prev) => (prev > 0.35 ? 0.14 : prev));
        }, 380);
      },
      onFinal: (text) => {
        consecutiveVoiceErrorRef.current = 0;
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
        const isTransient = voiceErr.code === "no-speech" || voiceErr.code === "aborted";
        consecutiveVoiceErrorRef.current += 1;
        if (!isTransient || consecutiveVoiceErrorRef.current >= 3) {
          setErrorMessage(voiceErr.fix ? `${voiceErr.message} ${voiceErr.fix}` : voiceErr.message);
          activeListeningRef.current = false;
          clearRestartTimer();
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
    consecutiveVoiceErrorRef.current = 0;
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

  // StrictMode-safe voice entry & greeting
  useEffect(() => {
    mountedRef.current = true;
    const greeting = pickAgentGreeting("translator", firstName, agent.name, "en", greetingSeed);
    setStatusMessage(greeting);

    activeListeningRef.current = true;
    if (hasUserTapped()) {
      speakPhrase(`${greeting} Ready to translate whenever you speak.`, "en", true);
    } else {
      listenRef.current();
      const onFirstTap = () => {
        markUserTapped();
        if (mountedRef.current && !isSpeakingRef.current && !sourceTextRef.current) {
          speakPhrase(greeting, "en", true);
        }
        window.removeEventListener("pointerdown", onFirstTap, true);
      };
      window.addEventListener("pointerdown", onFirstTap, { capture: true, once: true });
    }

    return () => {
      mountedRef.current = false;
      activeListeningRef.current = false;
      isSpeakingRef.current = false;
      clearRestartTimer();
      if (translateDebounceRef.current !== null) window.clearTimeout(translateDebounceRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      stopMeter();
      service.stopListening();
      service.stopSpeaking();
      setIsListening(false);
      setIsSpeaking(false);
    };
  }, [agent.name, clearRestartTimer, firstName, greetingSeed, service, speakPhrase, stopMeter]);

  useEffect(() => {
    if (activeListeningRef.current && !isSpeakingRef.current) {
      service.stopListening();
      scheduleContinuousRestart();
    }
  }, [scheduleContinuousRestart, service, sourceCode]);

  useEffect(() => {
    if (!pendingHandoff || pendingHandoff.targetAgentId !== "translator") return;
    const nextSrc = pendingHandoff.sourceLang ?? sourceCodeRef.current;
    const nextTgt =
      (pendingHandoff.customTargetName && findFluenciaLanguage(pendingHandoff.customTargetName)?.code) ??
      pendingHandoff.targetLang ??
      targetCodeRef.current;
    setSourceCode(nextSrc);
    setTargetCode(nextTgt);
    sourceCodeRef.current = nextSrc;
    targetCodeRef.current = nextTgt;
    if (pendingHandoff.forwardText) {
      setSourceText(pendingHandoff.forwardText);
      void runTranslation(pendingHandoff.forwardText, {
        overrideSource: nextSrc,
        overrideTarget: nextTgt,
        speakResult: true,
      });
    }
    onConsumeHandoff?.();
  }, [onConsumeHandoff, pendingHandoff, runTranslation]);

  // Editing Tools Handlers (1-6)
  async function handleRunEditingTool(
    mode: "alternatives" | "write" | "rephrase" | "shorten",
  ) {
    const baseText = translatedText.trim() || sourceText.trim();
    if (!baseText) return;
    setActiveEditTool(mode);
    setEditingBusy(true);
    setSuggestions([]);

    const tgtName = getFluenciaLanguageName(targetCode);
    const srcName = getFluenciaLanguageName(sourceCode);
    const remote = await callBackendAssist(mode, baseText, srcName, tgtName);

    let nextText = baseText;
    let alts: string[] = [];

    if (remote?.result) {
      nextText = remote.result;
      alts = remote.alternatives ?? [];
    } else if (mode === "alternatives") {
      alts = localAlternativeSuggestions(baseText);
      nextText = baseText;
    } else if (mode === "write") {
      nextText = localDeepLWritePolish(baseText);
    } else if (mode === "rephrase") {
      alts = localRephraseVariants(baseText);
      nextText = alts[0] ?? baseText;
    } else if (mode === "shorten") {
      nextText = localShortenText(baseText);
    }

    if (mode !== "alternatives" && nextText && nextText !== translatedText) {
      if (!originalBeforeEdit) setOriginalBeforeEdit(translatedText || baseText);
      setTranslatedText(nextText);
      setExpertSegments(buildExpertSegments(sourceText, nextText));
      setTrackChangesActive(true);
    }
    setSuggestions(alts);
    setEditingBusy(false);
  }

  function handleSaveToTranslationMemory() {
    if (!sourceText.trim() || !translatedText.trim()) return;
    const resolvedSource =
      sourceCode === AUTO_DETECT_CODE ? detectedSourceCode ?? "auto" : sourceCode;
    const entry = {
      id: `tm-${Date.now()}`,
      sourceText: sourceText.trim(),
      targetText: translatedText.trim(),
      sourceLang: resolvedSource,
      targetLang: targetCode,
      approvedAt: new Date().toISOString(),
    };
    const filtered = customization.translationMemory.filter(
      (m) => !(m.sourceText.toLowerCase() === entry.sourceText.toLowerCase() && m.targetLang === entry.targetLang),
    );
    updateCustomizationState({
      ...customization,
      translationMemory: [entry, ...filtered].slice(0, 100),
    });
    setTmMatched(true);
    setStatusMessage("Approved translation saved to Translation Memory.");
  }

  async function handleFetchWebsite(url: string) {
    if (isOfflineNow) {
      throw new Error("Wi-Fi is off. Turn Wi-Fi back on to fetch live webpages, or paste text directly.");
    }
    const token = getToken();
    if (!token) {
      throw new Error("Please sign in to fetch remote webpage content.");
    }
    const res = await fetch(`${API_BASE_URL}/agents/translator/fetch-url`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ url }),
    });
    const body = (await res.json()) as { title?: string; text?: string; detail?: string };
    if (!res.ok || !body.text) {
      throw new Error(body.detail || "Could not extract readable text from that URL.");
    }
    const combined = body.title ? `${body.title}\n\n${body.text}` : body.text;
    handleSourceTextChange(combined, true);
  }

  function handleQuickSubmit() {
    const val = quickInput.trim();
    if (!val) return;
    markUserTapped();
    setQuickInput("");
    setSourceText(val);
    sourceTextRef.current = val;
    processSpokenInput(val);
  }

  async function handleCopyTranslation() {
    if (!translatedText.trim()) return;
    try {
      await navigator.clipboard.writeText(translatedText);
      setCopiedResult(true);
      window.setTimeout(() => setCopiedResult(false), 1600);
    } catch {
      // Ignore clipboard failures.
    }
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

  const trackDiffTokens = useMemo(
    () =>
      trackChangesActive && originalBeforeEdit
        ? computeTrackChangesDiff(originalBeforeEdit, translatedText)
        : [],
    [originalBeforeEdit, trackChangesActive, translatedText],
  );

  const activeCustomPills = [
    customization.formality !== "auto" ? `Formality: ${customization.formality}` : null,
    customization.writingStyle !== "standard" ? `Style: ${customization.writingStyle}` : null,
    customization.tone !== "neutral" ? `Tone: ${customization.tone}` : null,
    customization.glossary.some((g) => g.enabled)
      ? `Glossary (${customization.glossary.filter((g) => g.enabled).length})`
      : null,
  ].filter(Boolean) as string[];

  return (
    <div className="fl2-shell" data-kit="fluencia-workspace">
      {muteToast && (
        <div className="fl2-toast" role="status" aria-live="polite">
          <div>
            <strong>{muteToast.title}</strong>
            <span>{muteToast.detail}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setMuteToast(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* TOP WIREFRAME ROW: Left compact Voice Card | Center 4 Capture Tiles | Right History + Download Packages */}
      <header className="fl2-top-row">
        <aside className="fl2-voice-card" aria-label="Fluencia voice control">
          <div className="fl2-voice-top">
            <Orb size="md" state={orbState} intensity={orbIntensity} />
            <div className="fl2-voice-meta">
              <span className={`fl2-listen-pill ${isListening || isSpeaking ? "active" : ""}`}>
                <span className="fl2-dot" aria-hidden="true" />
                {isSpeaking
                  ? "Speaking"
                  : isTranslating
                    ? "Translating"
                    : isListening
                      ? "Listening"
                      : "Paused"}
              </span>
              <p className="fl2-voice-sub">
                {liveTranscript.trim()
                  ? liveTranscript
                  : statusMessage || `Hello ${firstName || "there"}! Speak or type.`}
              </p>
            </div>
          </div>

          <div className="fl2-voice-btns">
            <button
              type="button"
              className="fl2-btn-primary"
              onClick={isListening ? stopVoice : startVoice}
            >
              {isListening ? "Stop live voice" : "Start live voice"}
            </button>
            <button type="button" className="fl2-btn-secondary" onClick={toggleMute}>
              {isMuted ? "Unmute" : "Mute"}
            </button>
          </div>

          <form
            className="fl2-quick-bar"
            onSubmit={(e) => {
              e.preventDefault();
              handleQuickSubmit();
            }}
          >
            <input
              aria-label="Type, insert, or capture text"
              value={quickInput}
              onChange={(e) => {
                const nextVal = e.target.value;
                setQuickInput(nextVal);
                handleSourceTextChange(nextVal);
              }}
              placeholder="Type / insert / capture..."
            />
            <button
              type="submit"
              className="fl2-send-circle"
              disabled={!quickInput.trim() || isTranslating}
              aria-label="Send"
              title="Send"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <path d="M22 2 11 13" />
                <path d="m22 2-7 20-4-9-9-4 20-7Z" />
              </svg>
            </button>
          </form>
        </aside>

        {/* Center 4 Symbol-Only Capture Tiles with Hover Popups */}
        <nav className="fl2-capture-row" aria-label="Input sources">
          <button
            type="button"
            className="fl2-capture-tile fl2-tip-btn"
            data-tooltip="Camera / Gallery"
            aria-label="Camera / Gallery"
            onClick={() => setCaptureModal("camera")}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
              <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z" />
              <circle cx="12" cy="13" r="3.5" />
            </svg>
          </button>

          <button
            type="button"
            className="fl2-capture-tile fl2-tip-btn"
            data-tooltip="Video"
            aria-label="Video"
            onClick={() => setCaptureModal("video")}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
              <rect x="2" y="5" width="14" height="14" rx="3" />
              <path d="m16 10 6-3v10l-6-3v-4Z" />
            </svg>
          </button>

          <button
            type="button"
            className="fl2-capture-tile fl2-tip-btn"
            data-tooltip="Document"
            aria-label="Document"
            onClick={() => setCaptureModal("document")}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
              <path d="M14 2v6h6" />
              <path d="M8 13h8" />
              <path d="M8 17h5" />
            </svg>
          </button>

          <button
            type="button"
            className="fl2-capture-tile fl2-tip-btn"
            data-tooltip="Website"
            aria-label="Website"
            onClick={() => setCaptureModal("website")}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M3 12h18" />
              <path d="M12 3a14 14 0 0 1 0 18" />
              <path d="M12 3a14 14 0 0 0 0 18" />
            </svg>
          </button>
        </nav>

        {/* Top-Right Symbol-Only History & Download Packages */}
        <div className="fl2-top-actions">
          <button
            type="button"
            className="fl2-icon-pill fl2-tip-btn"
            data-tooltip={`History (${history.length})`}
            aria-label="History"
            onClick={() => setShowHistoryModal(true)}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
              <path d="M12 7v5l3 2" />
            </svg>
            {history.length > 0 && <span className="fl2-badge-count">{history.length}</span>}
          </button>

          <button
            type="button"
            className={`fl2-icon-pill fl2-tip-btn ${isOfflineNow ? "offline" : ""}`}
            data-tooltip={
              isOfflineNow
                ? `Download packages · Offline (${downloadedCodes.length} ready)`
                : `Download packages (${downloadedCodes.length} ready)`
            }
            aria-label="Download packages"
            onClick={() => setShowPackagesModal(true)}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
              <path d="M12 3v12" />
              <path d="m7 10 5 5 5-5" />
              <path d="M4 19h16" />
            </svg>
            <span className="fl2-badge-count">{isOfflineNow ? "Off" : downloadedCodes.length}</span>
          </button>
        </div>
      </header>

      {errorMessage && (
        <div className="fl-error" role="alert">
          <span>{errorMessage}</span>
        </div>
      )}

      {/* CENTER LARGE ROUNDED SPLIT-PANE TRANSLATION WORKSPACE */}
      <section className="fl2-split-shell" aria-label="Translation workspace">
        {/* LEFT PANE: Source Text + Editing tools & Customization buttons */}
        <div className="fl2-pane fl2-pane-left">
          <div className="fl2-pane-head">
            <div className="fl2-pane-badges">
              {sourceCode === AUTO_DETECT_CODE && detectedSourceName ? (
                <span className="fl2-detected-pill">
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M12 2 14.4 8.6 21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4L12 2Z" />
                  </svg>
                  Detected: {detectedSourceName}
                </span>
              ) : (
                <span className="fl2-pane-title">{getFluenciaLanguageName(sourceCode)}</span>
              )}
            </div>

            <div className="fl2-pane-mini-actions">
              {sourceText.trim() && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      markUserTapped();
                      if (mutedRef.current) {
                        triggerFirstTimeMuteToast("output");
                      } else {
                        speakPhrase(sourceText, detectedSourceCode ?? sourceCode, activeListeningRef.current);
                      }
                    }}
                  >
                    Speak
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSourceTextChange("")}
                  >
                    Clear
                  </button>
                </>
              )}
            </div>
          </div>

          <textarea
            className="fl2-editor-area"
            aria-label="Source text to translate"
            value={sourceText}
            onChange={(e) => handleSourceTextChange(e.target.value)}
            placeholder="Start typing, speaking into your mic, or import via Camera, Video, Document, or Website..."
          />

          <div className="fl2-pane-foot">
            <div className="fl2-tools-triggers">
              <button
                type="button"
                className={`fl2-tool-circle-btn ${openDrawer === "editing" ? "active" : ""}`}
                onClick={() => setOpenDrawer((prev) => (prev === "editing" ? null : "editing"))}
              >
                <span className="fl2-circle-ring editing" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                  </svg>
                </span>
                <span>Editing tools</span>
              </button>

              <button
                type="button"
                className={`fl2-tool-circle-btn ${openDrawer === "customization" ? "active" : ""}`}
                onClick={() =>
                  setOpenDrawer((prev) => (prev === "customization" ? null : "customization"))
                }
              >
                <span className="fl2-circle-ring custom" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
                  </svg>
                </span>
                <span>Customization</span>
              </button>
            </div>

            <span className="fl2-char-count">{sourceText.length} chars</span>
          </div>

          {openDrawer === "editing" && (
            <EditingToolsPopover
              hasText={Boolean(sourceText.trim() || translatedText.trim())}
              activeTool={activeEditTool}
              busy={editingBusy}
              suggestions={suggestions}
              trackChangesActive={trackChangesActive}
              expertEditorActive={expertEditorActive}
              onRunAlternatives={() => void handleRunEditingTool("alternatives")}
              onRunDeepLWrite={() => void handleRunEditingTool("write")}
              onRunRephrase={() => void handleRunEditingTool("rephrase")}
              onRunShorten={() => void handleRunEditingTool("shorten")}
              onToggleTrackChanges={() => {
                if (!originalBeforeEdit) setOriginalBeforeEdit(translatedText || sourceText);
                setTrackChangesActive((prev) => !prev);
              }}
              onToggleExpertEditor={() => {
                setExpertSegments(buildExpertSegments(sourceText, translatedText));
                setExpertEditorActive((prev) => !prev);
              }}
              onApplySuggestion={(chosen) => {
                if (!originalBeforeEdit) setOriginalBeforeEdit(translatedText);
                setTranslatedText(chosen);
                setExpertSegments(buildExpertSegments(sourceText, chosen));
                setSuggestions([]);
              }}
              onClose={() => setOpenDrawer(null)}
            />
          )}

          {openDrawer === "customization" && (
            <CustomizationPopover
              state={customization}
              onUpdate={(next) => {
                updateCustomizationState(next);
                if (sourceText.trim()) {
                  void runTranslation(sourceText, { speakResult: false, saveToHistory: false });
                }
              }}
              onUseMemoryEntry={(memSrc, memTgt, memSrcLang, memTgtLang) => {
                setSourceCode(memSrcLang);
                setTargetCode(memTgtLang);
                setSourceText(memSrc);
                setTranslatedText(memTgt);
                setTmMatched(true);
                setOpenDrawer(null);
              }}
              onClose={() => setOpenDrawer(null)}
            />
          )}
        </div>

        {/* CENTER VERTICAL DIVIDER */}
        <div className="fl2-split-divider" aria-hidden="true" />

        {/* RIGHT PANE: Translation / Track Changes / Expert Editor */}
        <div className="fl2-pane fl2-pane-right">
          <div className="fl2-pane-head">
            <div className="fl2-pane-badges">
              <span className="fl2-pane-title">{getFluenciaLanguageName(targetCode)}</span>
              {engineBadge && <span className="fl2-engine-pill">{engineBadge}</span>}
              {tmMatched && <span className="fl2-tm-pill">100% TM Match</span>}
              {activeCustomPills.map((pill) => (
                <span key={pill} className="fl2-custom-pill">{pill}</span>
              ))}
            </div>

            <div className="fl2-pane-mini-actions">
              {translatedText.trim() && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      markUserTapped();
                      if (mutedRef.current) {
                        triggerFirstTimeMuteToast("output");
                      } else {
                        speakPhrase(translatedText, targetCode, activeListeningRef.current);
                      }
                    }}
                  >
                    Speak
                  </button>
                  <button type="button" onClick={() => void handleCopyTranslation()}>
                    {copiedResult ? "Copied" : "Copy"}
                  </button>
                  <button type="button" onClick={handleSaveToTranslationMemory}>
                    Save TM
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="fl2-output-wrap">
            {isTranslating ? (
              <p className="fl2-placeholder-output">Translating to {getFluenciaLanguageName(targetCode)}...</p>
            ) : expertEditorActive && expertSegments.length > 0 ? (
              <div className="fl2-expert-editor">
                <div className="fl2-expert-head">
                  <strong>Expert Editor · Manual Segment Review</strong>
                  <button
                    type="button"
                    onClick={() => {
                      const joined = expertSegments.map((s) => s.target).join(" ").trim();
                      setTranslatedText(joined);
                      setExpertSegments((prev) => prev.map((s) => ({ ...s, approved: true })));
                      handleSaveToTranslationMemory();
                      setExpertEditorActive(false);
                    }}
                  >
                    Approve All & Save TM
                  </button>
                </div>
                {expertSegments.map((seg) => (
                  <div key={seg.id} className={`fl2-expert-seg ${seg.approved ? "approved" : ""}`}>
                    <small>{seg.source || "Segment"}</small>
                    <input
                      value={seg.target}
                      onChange={(e) => {
                        const val = e.target.value;
                        setExpertSegments((prev) =>
                          prev.map((item) => (item.id === seg.id ? { ...item, target: val } : item)),
                        );
                      }}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setExpertSegments((prev) =>
                          prev.map((item) =>
                            item.id === seg.id ? { ...item, approved: !item.approved } : item,
                          ),
                        )
                      }
                    >
                      {seg.approved ? "Approved" : "Approve"}
                    </button>
                  </div>
                ))}
              </div>
            ) : trackChangesActive && trackDiffTokens.length > 0 ? (
              <div className="fl2-track-view">
                <div className="fl2-expert-head">
                  <strong>Track Changes</strong>
                  <div className="fl2-pane-mini-actions">
                    <button
                      type="button"
                      onClick={() => {
                        setOriginalBeforeEdit(translatedText);
                        setTrackChangesActive(false);
                      }}
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTranslatedText(originalBeforeEdit);
                        setTrackChangesActive(false);
                      }}
                    >
                      Revert
                    </button>
                  </div>
                </div>
                <p className="fl2-diff-text">
                  {trackDiffTokens.map((tok, i) =>
                    tok.kind === "add" ? (
                      <ins key={i}>{tok.text}</ins>
                    ) : tok.kind === "del" ? (
                      <del key={i}>{tok.text}</del>
                    ) : (
                      <span key={i}>{tok.text}</span>
                    ),
                  )}
                </p>
              </div>
            ) : translatedText.trim() ? (
              <>
                <p className="fl2-translated-output">{translatedText}</p>
                {pronunciation && <p className="fl2-pronunciation">Say: {pronunciation}</p>}
              </>
            ) : (
              <p className="fl2-placeholder-output">
                Translation will appear here — works across 249 languages, including offline downloaded packages when Wi-Fi is off.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* BOTTOM WIREFRAME BAR: Select language | Waveform + Swap | English | Integrate with apps */}
      <footer className="fl2-bottom-bar">
        <div className="fl2-bottom-selects">
          <FluenciaLanguagePicker
            id="fluencia-source-picker"
            value={sourceCode}
            placeholderLabel="Select language"
            allowDetect
            detectedName={detectedSourceName}
            recentCodes={recentLangs}
            onChange={(code) => {
              setSourceCode(code);
              sourceCodeRef.current = code;
              if (code !== AUTO_DETECT_CODE) {
                setDetectedSourceCode(null);
                setDetectedSourceName(null);
                recordRecentLanguage(code);
              }
              if (sourceTextRef.current.trim()) {
                void runTranslation(sourceTextRef.current, { overrideSource: code });
              }
            }}
          />

          <button
            type="button"
            className="fl2-wave-swap"
            onClick={handleSwapLanguages}
            title="Swap languages"
            aria-label="Swap languages"
          >
            <span
              className={`fl2-wave-bars ${isListening || isSpeaking || isTranslating ? "active" : ""}`}
              aria-hidden="true"
            >
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
            </span>
          </button>

          <FluenciaLanguagePicker
            id="fluencia-target-picker"
            value={targetCode}
            placeholderLabel="English"
            recentCodes={recentLangs}
            onChange={(code) => {
              setTargetCode(code);
              targetCodeRef.current = code;
              recordRecentLanguage(code);
              if (sourceTextRef.current.trim()) {
                void runTranslation(sourceTextRef.current, { overrideTarget: code });
              }
            }}
          />
        </div>

        <button
          type="button"
          className="fl2-integrate-btn fl2-tip-btn fl2-tip-top-left"
          data-tooltip="Integrate with apps"
          aria-label="Integrate with apps"
          onClick={() => setShowIntegrateModal(true)}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect x="3" y="3" width="7" height="7" rx="1.5" />
            <rect x="14" y="3" width="7" height="7" rx="1.5" />
            <rect x="3" y="14" width="7" height="7" rx="1.5" />
            <path d="M14 17.5h7" />
            <path d="M17.5 14v7" />
          </svg>
        </button>
      </footer>

      {/* MODALS */}
      <CaptureInputModal
        kind={captureModal}
        onImportText={(importedText) => handleSourceTextChange(importedText, true)}
        onLiveMirrorText={(liveImported) => handleSourceTextChange(liveImported, false)}
        onFetchWebsite={handleFetchWebsite}
        onClose={() => setCaptureModal(null)}
      />

      {showPackagesModal && (
        <DownloadPackagesModal
          downloadedCodes={downloadedCodes}
          simulatedOffline={simulatedOffline}
          isBrowserOnline={isBrowserOnline}
          onTogglePackage={(code) => {
            const exists = downloadedCodes.includes(code);
            const next = exists
              ? downloadedCodes.filter((c) => c !== code)
              : [...downloadedCodes, code];
            setDownloadedCodes(saveDownloadedPackageCodes(next));
          }}
          onDownloadAllPopular={() => {
            const allStarter = OFFLINE_PACKAGE_CATALOG.map((p) => p.code);
            setDownloadedCodes(saveDownloadedPackageCodes([...downloadedCodes, ...allStarter]));
          }}
          onToggleSimulatedOffline={() => {
            const next = !simulatedOffline;
            setSimulatedOffline(next);
            saveSimulatedOffline(next);
          }}
          onClose={() => setShowPackagesModal(false)}
        />
      )}

      {showHistoryModal && (
        <HistoryDrawerModal
          items={history}
          onLoadItem={(item) => {
            setSourceCode(item.sourceCode || AUTO_DETECT_CODE);
            setTargetCode(item.targetCode);
            setSourceText(item.sourceText);
            setTranslatedText(item.translatedText);
            setPronunciation(item.pronunciation);
            setShowHistoryModal(false);
          }}
          onSpeakItem={(item) => {
            markUserTapped();
            speakPhrase(item.translatedText, item.targetCode, true);
          }}
          onDeleteItem={(id) => {
            const next = history.filter((h) => h.id !== id);
            setHistory(next);
            saveHistory(next);
          }}
          onClearAll={() => {
            setHistory([]);
            saveHistory([]);
          }}
          onClose={() => setShowHistoryModal(false)}
        />
      )}

      {showIntegrateModal && (
        <IntegrateAppsModal
          sourceText={sourceText}
          translatedText={translatedText}
          sourceLabel={detectedSourceName ?? getFluenciaLanguageName(sourceCode)}
          targetLabel={getFluenciaLanguageName(targetCode)}
          onSendToNoteBloom={() => {
            setShowIntegrateModal(false);
            const payload = `${sourceText}\n\n(${getFluenciaLanguageName(targetCode)}): ${translatedText}`;
            onVoiceCommandRef.current?.({
              type: "open_agent",
              agentId: "notebloom",
              forwardText: payload.trim(),
              spokenConfirmation: "Sending translation to NoteBloom.",
            });
          }}
          onSendToTicksy={() => {
            setShowIntegrateModal(false);
            onVoiceCommandRef.current?.({
              type: "open_agent",
              agentId: "todo",
              forwardText: translatedText || sourceText,
              spokenConfirmation: "Sending translation to Ticksy.",
            });
          }}
          onClose={() => setShowIntegrateModal(false)}
        />
      )}
    </div>
  );
}
