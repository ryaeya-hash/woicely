import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAgentChat } from "../hooks/useAgentChat";
import { useAgentVoice } from "../hooks/useAgentVoice";
import type { AgentSummary } from "../lib/auth";
import { nextGreetingSeed, pickAgentGreeting } from "../lib/agentGreetings";
import {
  parseGlobalVoiceCommand,
  type PendingAgentHandoff,
  type VoiceCommandAction,
} from "../lib/voiceCommandRouter";
import {
  hasUserTapped,
  markUserTapped,
  parseTranslatorOutput,
  stripTranslationCommandWrappers,
  translateWithoutGeminiApi,
  type VoiceLangCode,
} from "../voice";
import { AgentDataSlot, hasAgentDataPanel } from "./AgentDataSlot";
import {
  ChatMessageBubbles,
  ConversationListPanel,
} from "./ChatMessageList";
import { ChatVoiceComposer } from "./ChatVoiceComposer";
import { ConfirmActionCard } from "./ConfirmActionCard";
import { FluenciaTranslatorBar } from "./FluenciaTranslatorBar";
import { MemoryPanel } from "./MemoryPanel";
import { NestaCarePanel } from "./NestaCarePanel";
import { getNestaCopy } from "./nestaI18n";
import { Orb, type OrbState } from "./Orb";

interface AgentChatViewProps {
  agent: AgentSummary;
  userName?: string | null;
  onVoiceCommand?: (action: VoiceCommandAction) => void;
  pendingHandoff?: PendingAgentHandoff | null;
  onConsumeHandoff?: () => void;
}

export function extractFirstName(fullName?: string | null): string | null {
  const trimmed = fullName?.trim();
  if (!trimmed) {
    return null;
  }
  const [first] = trimmed.split(/\s+/);
  return first || null;
}

/**
 * Single locked, voice-first screen rendered for every assistant at /app/agents/:id.
 * Layout, orb, mic, greeting structure, and controls stay identical across assistants;
 * only theme colours and manifest copy change.
 */
export function AgentChatView({
  agent,
  userName,
  onVoiceCommand,
  pendingHandoff,
  onConsumeHandoff,
}: AgentChatViewProps) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"chat" | "data">("chat");
  const [inputText, setInputText] = useState("");
  const [greetingSeed, setGreetingSeed] = useState(() =>
    nextGreetingSeed(agent.id),
  );
  const [translatorSourceLang, setTranslatorSourceLang] =
    useState<VoiceLangCode>("en");
  const [translatorTargetLang, setTranslatorTargetLang] =
    useState<VoiceLangCode>("kn");
  const [customTargetLang, setCustomTargetLang] = useState("");
  const [isTranslatingLocal, setIsTranslatingLocal] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const spokenGreetingKeyRef = useRef<string | null>(null);
  const consumedHandoffRef = useRef<number | null>(null);
  const translatorTargetLangRef = useRef<VoiceLangCode>(translatorTargetLang);
  translatorTargetLangRef.current = translatorTargetLang;
  const customTargetLangRef = useRef(customTargetLang);
  customTargetLangRef.current = customTargetLang;
  const speakReplyRef = useRef<(text: string, overrideLang?: string) => void>(
    () => {},
  );
  const speakStreamRef = useRef<(sentence: string, isFirst: boolean) => void>(
    () => {},
  );
  const sendTranslatedRef = useRef<(rawText: string) => void>(() => {});
  const runTranslatorRef = useRef<
    (
      phrase: string,
      srcLang: VoiceLangCode,
      tgtLang: VoiceLangCode,
      customTarget: string,
    ) => void
  >(() => {});

  const isTranslator = agent.id === "translator";

  const {
    conversations,
    historyLoading,
    activeConversationId,
    messages,
    pendingActions,
    resolvingActionId,
    actionErrors,
    loadingMessages,
    isStreaming,
    waitingFirstToken,
    statusMessage,
    streamingBubbleId,
    errorMessage,
    failedPrompt,
    selectConversation,
    startNewChat,
    removeConversation,
    sendMessage,
    appendLocalTurn,
    stopStreaming,
    confirmPendingAction,
    cancelPendingAction,
  } = useAgentChat({
    agentId: agent.id,
    autoLoadLatest: !isTranslator,
    onAssistantReply: (text) => {
      if (isTranslator) {
        const parsed = parseTranslatorOutput(text);
        const langForVoice = customTargetLangRef.current.trim()
          ? "en"
          : translatorTargetLangRef.current;
        speakReplyRef.current(parsed.translation, langForVoice);
        return;
      }
      speakReplyRef.current(text);
    },
    onAssistantSentence: (sentence, isFirst) => {
      if (isTranslator) {
        // Speak the full parsed translation line cleanly once finished.
        return;
      }
      speakStreamRef.current(sentence, isFirst);
    },
    onPendingActionProposed: () =>
      speakReplyRef.current("Please check the card and tap Confirm."),
  });

  const hasPendingConfirmation = pendingActions.some(
    (item) => item.status === "pending",
  );

  const voice = useAgentVoice({
    agentId: agent.id,
    manifestLanguages: agent.languages,
    voiceConfig: agent.voice,
    replyVoiceLang: isTranslator
      ? customTargetLang.trim()
        ? "en"
        : translatorTargetLang
      : undefined,
    isStreaming,
    hasPendingConfirmation,
    onInterimTranscript: (text) => setInputText(text),
    onFinalTranscript: (text) => {
      setInputText("");
      sendTranslatedRef.current(text);
    },
  });

  speakReplyRef.current = voice.speakReply;
  speakStreamRef.current = voice.speakStreamSentence;

  runTranslatorRef.current = (
    phrase: string,
    srcLang: VoiceLangCode,
    tgtLang: VoiceLangCode,
    customTarget: string,
  ) => {
    translatorTargetLangRef.current = tgtLang;
    customTargetLangRef.current = customTarget;

    const cleanDisplay = stripTranslationCommandWrappers(phrase) || phrase;
    setIsTranslatingLocal(true);
    void translateWithoutGeminiApi(phrase, srcLang, tgtLang, customTarget)
      .then((result) => {
        appendLocalTurn(cleanDisplay, result.formattedReply);
      })
      .finally(() => {
        setIsTranslatingLocal(false);
      });
  };

  sendTranslatedRef.current = (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) {
      return;
    }
    const cmd = parseGlobalVoiceCommand(trimmed, agent.id);
    if (cmd) {
      if (cmd.type === "set_theme" || cmd.type === "open_home") {
        if (cmd.spokenConfirmation) {
          speakReplyRef.current(cmd.spokenConfirmation, "en");
        }
        onVoiceCommand?.(cmd);
        return;
      }
      if (cmd.type === "open_agent" && cmd.agentId !== agent.id && onVoiceCommand) {
        if (cmd.spokenConfirmation && !cmd.forwardText) {
          speakReplyRef.current(cmd.spokenConfirmation, "en");
        }
        onVoiceCommand(cmd);
        return;
      }
      if (cmd.type === "open_agent" && cmd.agentId === "translator" && isTranslator) {
        const nextSrc = cmd.sourceLang ?? translatorSourceLang;
        const nextTgt = cmd.targetLang ?? translatorTargetLang;
        const nextCustom = cmd.customTargetName ?? "";
        if (cmd.sourceLang) {
          setTranslatorSourceLang(nextSrc);
          voice.selectVoiceLang(nextSrc);
        }
        if (cmd.targetLang) {
          setTranslatorTargetLang(nextTgt);
          setCustomTargetLang("");
        } else if (cmd.customTargetName) {
          setCustomTargetLang(nextCustom);
        }
        if (cmd.forwardText) {
          runTranslatorRef.current(cmd.forwardText, nextSrc, nextTgt, nextCustom);
        }
        return;
      }
    }

    if (!isTranslator) {
      void sendMessage(trimmed);
      return;
    }
    runTranslatorRef.current(
      trimmed,
      translatorSourceLang,
      translatorTargetLang,
      customTargetLang,
    );
  };

  const firstName = extractFirstName(userName);
  const isNesta = agent.id === "nesta";
  const nestaCopy = isNesta ? getNestaCopy(voice.voiceLang) : null;
  const personalGreeting =
    nestaCopy && voice.voiceLang !== "en"
      ? nestaCopy.personalGreeting(firstName)
      : pickAgentGreeting(
          agent.id,
          firstName,
          agent.name,
          voice.voiceLang,
          greetingSeed,
        );
  const displayedTagline = nestaCopy ? nestaCopy.tagline : agent.tagline;
  const displayedGreeting = nestaCopy ? nestaCopy.agentGreeting : agent.greeting;
  const displayedSuggestions = nestaCopy
    ? nestaCopy.suggestions
    : agent.suggestions.slice(0, 3);
  const hearItLabel = nestaCopy ? nestaCopy.hearIt : "Hear it";
  const displayedAudienceTag = nestaCopy
    ? nestaCopy.audienceTag
    : agent.audienceTag;
  const fullSpokenGreeting = `${personalGreeting} ${displayedGreeting}`;
  const showDataTab = hasAgentDataPanel(agent.id);

  useEffect(() => {
    setHistoryOpen(false);
    setMemoryOpen(false);
    setActiveTab("chat");
    setInputText("");
    setGreetingSeed(nextGreetingSeed(agent.id));
    spokenGreetingKeyRef.current = null;
  }, [agent.id]);

  useEffect(() => {
    if (
      !pendingHandoff ||
      pendingHandoff.targetAgentId !== agent.id ||
      loadingMessages ||
      consumedHandoffRef.current === pendingHandoff.issuedAt
    ) {
      return;
    }
    consumedHandoffRef.current = pendingHandoff.issuedAt;

    const nextSrc = pendingHandoff.sourceLang ?? translatorSourceLang;
    const nextTgt = pendingHandoff.targetLang ?? translatorTargetLang;
    const nextCustom = pendingHandoff.customTargetName ?? "";

    if (isTranslator) {
      if (pendingHandoff.sourceLang) {
        setTranslatorSourceLang(nextSrc);
        voice.selectVoiceLang(nextSrc);
      }
      if (pendingHandoff.targetLang) {
        setTranslatorTargetLang(nextTgt);
        setCustomTargetLang("");
      } else if (pendingHandoff.customTargetName) {
        setCustomTargetLang(nextCustom);
      }
    }

    if (pendingHandoff.forwardText) {
      // Suppress welcome chatter so the requested handoff phrase executes and speaks immediately.
      spokenGreetingKeyRef.current = `${agent.id}:${activeConversationId ?? "new"}`;
      if (isTranslator) {
        runTranslatorRef.current(
          pendingHandoff.forwardText,
          nextSrc,
          nextTgt,
          nextCustom,
        );
      } else {
        void sendMessage(pendingHandoff.forwardText);
      }
    }

    onConsumeHandoff?.();
  }, [
    activeConversationId,
    agent.id,
    isTranslator,
    loadingMessages,
    onConsumeHandoff,
    pendingHandoff,
    sendMessage,
    translatorSourceLang,
    translatorTargetLang,
    voice,
  ]);

  useEffect(() => {
    if (loadingMessages || voice.isMuted) {
      return;
    }
    const greetingKey = `${agent.id}:${activeConversationId ?? "new"}`;
    if (spokenGreetingKeyRef.current === greetingKey) {
      return;
    }
    spokenGreetingKeyRef.current = greetingKey;
    const openingSpeech =
      messages.length === 0 ? fullSpokenGreeting : personalGreeting;
    speakReplyRef.current(openingSpeech, voice.voiceLang);

    // If the browser hadn't received a user tap yet and blocked unprompted TTS,
    // also trigger once on the very next tap anywhere in the app if not speaking.
    if (!hasUserTapped() && typeof window !== "undefined") {
      const retryOnFirstGesture = () => {
        markUserTapped();
        window.removeEventListener("pointerdown", retryOnFirstGesture, true);
        if (!voice.isSpeaking && !voice.isMuted) {
          speakReplyRef.current(openingSpeech, voice.voiceLang);
        }
      };
      window.addEventListener("pointerdown", retryOnFirstGesture, {
        capture: true,
        once: true,
      });
      return () => {
        window.removeEventListener("pointerdown", retryOnFirstGesture, true);
      };
    }
  }, [
    activeConversationId,
    agent.id,
    fullSpokenGreeting,
    loadingMessages,
    messages.length,
    personalGreeting,
    voice.isMuted,
    voice.isSpeaking,
  ]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, pendingActions, isStreaming]);

  function handleHearGreeting() {
    markUserTapped();
    voice.interruptSpeech();
    voice.speakReply(fullSpokenGreeting, voice.voiceLang);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || isStreaming) {
      return;
    }
    voice.interruptSpeech();
    setInputText("");
    sendTranslatedRef.current(trimmed);
  }

  const orbState: OrbState = voice.isListening
    ? "listening"
    : waitingFirstToken || resolvingActionId !== null
      ? "thinking"
      : voice.isSpeaking
        ? "speaking"
        : "idle";

  return (
    <div
      data-kit="locked-agent-screen"
      data-agent-id={agent.id}
      className="flex flex-1 flex-col gap-6"
    >
      {/* Agent Mesh Header */}
      <section className="relative overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] px-6 py-7 sm:px-9">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-75"
          style={{
            background: `
              radial-gradient(circle at 18% 25%, color-mix(in srgb, ${agent.gradient[0]} 38%, transparent) 0%, transparent 55%),
              radial-gradient(circle at 82% 30%, color-mix(in srgb, ${agent.gradient[1]} 34%, transparent) 0%, transparent 55%),
              radial-gradient(circle at 50% 90%, color-mix(in srgb, ${agent.accent} 22%, transparent) 0%, transparent 60%)
            `,
          }}
        />

        <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-5">
            <Orb
              state={orbState}
              colors={agent.gradient}
              intensity={voice.voiceLevel}
              size="md"
              className="!h-20 !w-20 sm:!h-24 sm:!w-24"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-3xl font-extrabold tracking-tight text-[var(--text)] sm:text-4xl">
                  {agent.name}
                </h2>
                {displayedAudienceTag && (
                  <span
                    className={`rounded-full px-3.5 py-1 font-bold text-white shadow-xs ${
                      isNesta ? "text-base" : "text-xs sm:text-sm"
                    }`}
                    style={{ backgroundColor: "var(--accent)" }}
                  >
                    {displayedAudienceTag}
                  </span>
                )}
              </div>
              <p
                className={`mt-1.5 text-[var(--text-muted)] ${
                  isNesta ? "text-lg leading-relaxed sm:text-xl" : "text-base"
                }`}
              >
                {displayedTagline}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {agent.languages.map((lang) => (
                  <span
                    key={lang}
                    className={`theme-transition rounded-full px-3 py-0.5 font-semibold uppercase ${
                      isNesta ? "text-base" : "text-[11px]"
                    }`}
                    style={{
                      color: isNesta ? "var(--text)" : "var(--accent)",
                      backgroundColor:
                        "color-mix(in srgb, var(--accent) 16%, transparent)",
                    }}
                  >
                    {lang}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center">
            <button
              type="button"
              onClick={() => {
                setMemoryOpen((prev) => !prev);
                setHistoryOpen(false);
              }}
              className={`theme-transition inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg)]/70 px-4 py-2 font-semibold text-[var(--text)] backdrop-blur-md hover:bg-[var(--surface-2)] ${
                isNesta ? "min-h-12 text-base" : "min-h-10 text-xs"
              }`}
            >
              <span>Memory</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setHistoryOpen((prev) => !prev);
                setMemoryOpen(false);
              }}
              className={`theme-transition inline-flex cursor-pointer items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg)]/70 px-4 py-2 font-semibold text-[var(--text)] backdrop-blur-md hover:bg-[var(--surface-2)] ${
                isNesta ? "min-h-12 text-base" : "min-h-10 text-xs"
              }`}
            >
              <span>Chats</span>
              <span
                className={`rounded-full px-2 py-0.5 ${
                  isNesta ? "text-base" : "text-[11px]"
                }`}
                style={{
                  color: isNesta ? "var(--text)" : "var(--accent)",
                  backgroundColor:
                    "color-mix(in srgb, var(--accent) 16%, transparent)",
                }}
              >
                {conversations.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                startNewChat();
                setHistoryOpen(false);
              }}
              disabled={isStreaming}
              className={`theme-transition inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 font-semibold text-white shadow-sm hover:opacity-95 disabled:cursor-default disabled:opacity-40 ${
                isNesta ? "min-h-12 text-base" : "min-h-10 text-xs"
              }`}
              style={{
                background: isNesta
                  ? "var(--accent)"
                  : "linear-gradient(135deg, var(--accent), var(--accent-2))",
              }}
            >
              <span>+ New chat</span>
            </button>
          </div>
        </div>

        {memoryOpen && (
          <div className="relative z-10 mt-5">
            <MemoryPanel agentId={agent.id} agentName={agent.name} />
          </div>
        )}

        {historyOpen && (
          <div className="relative z-10 mt-5">
            <ConversationListPanel
              agentName={agent.name}
              conversations={conversations}
              activeConversationId={activeConversationId}
              historyLoading={historyLoading}
              isStreaming={isStreaming}
              onSelect={async (id) => {
                const ok = await selectConversation(id);
                if (ok) {
                  setHistoryOpen(false);
                }
              }}
              onDelete={(id) => void removeConversation(id)}
            />
          </div>
        )}
      </section>

      {agent.id === "nesta" && (
        <NestaCarePanel
          userName={userName}
          voiceLang={voice.voiceLang}
          onSelectVoiceLang={voice.selectVoiceLang}
          onSpeak={(text) => voice.speakReply(text)}
        />
      )}

      {isTranslator && (
        <FluenciaTranslatorBar
          sourceLang={translatorSourceLang}
          targetLang={translatorTargetLang}
          customTargetName={customTargetLang}
          liveText={inputText}
          isListening={voice.isListening}
          isStreaming={isStreaming || isTranslatingLocal}
          messages={messages}
          onChangeSourceLang={(lang) => {
            setTranslatorSourceLang(lang);
            voice.selectVoiceLang(lang);
          }}
          onChangeTargetLang={(lang) => setTranslatorTargetLang(lang)}
          onChangeCustomTargetName={(value) => setCustomTargetLang(value)}
          onSwapLanguages={() => {
            if (customTargetLang.trim()) {
              return;
            }
            const prevSrc = translatorSourceLang;
            const prevTgt = translatorTargetLang;
            setTranslatorSourceLang(prevTgt);
            setTranslatorTargetLang(prevSrc);
            voice.selectVoiceLang(prevTgt);
          }}
          onSpeakText={(text, lang) => voice.speakReply(text, lang)}
        />
      )}

      {/* Chat Messages / Fixed Data Slot Container */}
      <section
        className={`theme-transition flex flex-1 flex-col justify-between rounded-3xl border bg-[var(--surface)]/85 p-5 backdrop-blur-xl sm:p-8 ${
          isTranslator && messages.length > 0 ? "min-h-0" : "min-h-[440px]"
        }`}
        style={{
          borderColor: "color-mix(in srgb, var(--accent) 24%, var(--border))",
        }}
      >
        {showDataTab && (
          <div className="mb-4 flex items-center gap-2 border-b border-[var(--border)] pb-3">
            <button
              type="button"
              onClick={() => setActiveTab("chat")}
              className={`theme-transition cursor-pointer rounded-full px-5 py-2 font-semibold ${
                isNesta ? "min-h-11 text-base" : "text-xs"
              } ${
                activeTab === "chat"
                  ? "text-white"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
              style={
                activeTab === "chat"
                  ? {
                      background: isNesta
                        ? "var(--accent)"
                        : "linear-gradient(135deg, var(--accent), var(--accent-2))",
                    }
                  : undefined
              }
            >
              Chat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("data")}
              className={`theme-transition cursor-pointer rounded-full px-5 py-2 font-semibold ${
                isNesta ? "min-h-11 text-base" : "text-xs"
              } ${
                activeTab === "data"
                  ? "text-white"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
              style={
                activeTab === "data"
                  ? {
                      background: isNesta
                        ? "var(--accent)"
                        : "linear-gradient(135deg, var(--accent), var(--accent-2))",
                    }
                  : undefined
              }
            >
              Data
            </button>
          </div>
        )}

        <div className="flex-1 space-y-4 overflow-y-auto pr-1">
          {showDataTab && activeTab === "data" ? (
            <AgentDataSlot agentId={agent.id} agentName={agent.name} />
          ) : loadingMessages ? (
            <div className="flex h-52 items-center justify-center text-base text-[var(--text-muted)]">
              Loading conversation...
            </div>
          ) : messages.length === 0 && pendingActions.length === 0 ? (
            <div className="flex min-h-[280px] flex-col items-center justify-center px-2 py-8 text-center">
              <p
                data-kit="agent-personal-greeting"
                className="font-display max-w-xl text-3xl font-extrabold tracking-tight text-[var(--text)] sm:text-4xl"
              >
                {personalGreeting}
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                <p
                  data-kit="agent-greeting"
                  className={`max-w-xl text-[var(--text-muted)] ${
                    isNesta ? "text-lg sm:text-2xl" : "max-w-lg text-base sm:text-lg"
                  }`}
                >
                  {displayedGreeting}
                </p>
                <button
                  type="button"
                  onClick={handleHearGreeting}
                  aria-label="Hear greeting"
                  className={`theme-transition inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg)]/80 font-semibold text-[var(--text)] hover:border-[var(--accent)] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                    isNesta ? "min-h-11 px-4 py-2 text-sm sm:text-base" : "min-h-9 px-3.5 py-1.5 text-xs"
                  }`}
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-4 w-4"
                    style={{ color: "var(--accent)" }}
                  >
                    <path d="M11 5 6 9H2v6h4l5 4V5Z" />
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                  </svg>
                  <span>{hearItLabel}</span>
                </button>
              </div>

              <div className="mt-7 flex max-w-2xl flex-wrap items-center justify-center gap-3">
                {displayedSuggestions.slice(0, 3).map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    disabled={isStreaming}
                    onClick={() => {
                      markUserTapped();
                      voice.interruptSpeech();
                      sendTranslatedRef.current(suggestion);
                    }}
                    className={`theme-transition cursor-pointer rounded-full border px-5 py-2.5 font-medium text-[var(--text)] hover:-translate-y-0.5 disabled:cursor-default disabled:opacity-40 ${
                      isNesta ? "min-h-14 text-base sm:text-lg" : "min-h-12 text-sm sm:text-base"
                    }`}
                    style={{
                      borderColor:
                        "color-mix(in srgb, var(--accent) 36%, var(--border))",
                      backgroundColor:
                        "color-mix(in srgb, var(--accent) 10%, var(--bg))",
                    }}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {!isTranslator && (
                <ChatMessageBubbles
                  messages={messages}
                  isStreaming={isStreaming}
                  streamingBubbleId={streamingBubbleId}
                  statusMessage={statusMessage}
                />
              )}
              {pendingActions.map((action) => (
                <ConfirmActionCard
                  key={action.id}
                  action={action}
                  busy={resolvingActionId === action.id}
                  error={actionErrors[action.id]}
                  onConfirm={confirmPendingAction}
                  onCancel={cancelPendingAction}
                />
              ))}
            </>
          )}
          <div ref={messagesEndRef} />
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-400/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-300"
          >
            <span>{errorMessage}</span>
            {failedPrompt && (
              <button
                type="button"
                onClick={() => void sendMessage(failedPrompt)}
                className="min-h-9 cursor-pointer rounded-xl border border-rose-300/40 bg-rose-500/20 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500/30"
              >
                Retry
              </button>
            )}
          </div>
        )}

        <ChatVoiceComposer
          agentId={agent.id}
          micVariant={agent.voice?.micVariant}
          accentGradient={isNesta ? "var(--accent)" : undefined}
          inputText={inputText}
          onInputChange={setInputText}
          onSubmit={handleSubmit}
          placeholder={`Message ${agent.name}...`}
          isStreaming={isStreaming}
          onStopStreaming={stopStreaming}
          voiceSupported={voice.voiceSupported}
          isSecureOrigin={voice.isSecureOrigin}
          isListening={voice.isListening}
          isSpeaking={voice.isSpeaking}
          voiceLevel={voice.voiceLevel}
          noSoundHeard={voice.noSoundHeard}
          isMuted={voice.isMuted}
          autoListen={voice.autoListen}
          voiceRate={voice.voiceRate}
          voiceLang={voice.voiceLang}
          voiceError={voice.voiceError}
          noVoiceHint={voice.noVoiceHint}
          onToggleListening={voice.toggleListening}
          onRetryListening={voice.startListening}
          onDismissVoiceError={voice.dismissVoiceError}
          onDismissNoVoiceHint={voice.dismissNoVoiceHint}
          onSelectVoiceLang={voice.selectVoiceLang}
          onToggleMute={voice.toggleMute}
          onToggleAutoListen={voice.toggleAutoListen}
          onSelectVoiceRate={voice.selectVoiceRate}
          onInterruptSpeech={voice.interruptSpeech}
        />
      </section>
    </div>
  );
}
