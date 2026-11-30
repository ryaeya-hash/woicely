
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useAgentChatContext } from "../context/AgentChatContext";
import { useAgentChat } from "../hooks/useAgentChat";
import { useAgentVoice } from "../hooks/useAgentVoice";
import type { AgentSummary } from "../lib/auth";
import { nextGreetingSeed, pickAgentGreeting } from "../lib/agentGreetings";
import { getLocalTimeContext, pickDynamicHomeCopy } from "../lib/timeGreeting";
import {
  parseGlobalVoiceCommand,
  type VoiceCommandAction,
} from "../lib/voiceCommandRouter";
import { hasUserTapped, markUserTapped } from "../voice";
import {
  ChatMessageBubbles,
  ConversationListPanel,
} from "./ChatMessageList";
import { ChatVoiceComposer } from "./ChatVoiceComposer";
import { ConfirmActionCard } from "./ConfirmActionCard";
import { MemoryPanel } from "./MemoryPanel";
import { Orb, type OrbState } from "./Orb";

interface HomeHubViewProps {
  userName?: string;
  echoAgent: AgentSummary | null;
  specializedAgents: AgentSummary[];
  agentsLoading: boolean;
  agentsError: string | null;
  missingAgentId?: string;
  onSelectAgent: (agentId: string) => void;
  onVoiceCommand?: (action: VoiceCommandAction) => void;
}

const DEFAULT_HOME_SUGGESTIONS = [
  "Explain a topic simply",
  "Help me brainstorm ideas",
  "Which assistant should I use for my task?",
];

/**
 * Home Hub (/app): hosts the base Echo voice/chat assistant directly alongside
 * the "Your assistants" cards for specialized agents.
 */
export function HomeHubView({
  userName,
  echoAgent,
  specializedAgents,
  agentsLoading,
  agentsError,
  missingAgentId,
  onSelectAgent,
  onVoiceCommand,
}: HomeHubViewProps) {
  const { getSession } = useAgentChatContext();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [inputText, setInputText] = useState("");
  const [greetingSeed] = useState(() => Math.floor(Math.random() * 1000));
  const [voiceGreetingSeed] = useState(() => nextGreetingSeed("echo"));
  const [timeCtx, setTimeCtx] = useState(() => getLocalTimeContext());

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const speakReplyRef = useRef<(text: string) => void>(() => {});
  const speakStreamRef = useRef<(sentence: string, isFirst: boolean) => void>(
    () => {},
  );
  const handleEchoInputRef = useRef<(rawText: string) => void>(() => {});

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
    stopStreaming,
    confirmPendingAction,
    cancelPendingAction,
  } = useAgentChat({
    agentId: "echo",
    autoLoadLatest: false,
    onAssistantReply: (text) => speakReplyRef.current(text),
    onAssistantSentence: (sentence, isFirst) =>
      speakStreamRef.current(sentence, isFirst),
    onPendingActionProposed: () =>
      speakReplyRef.current("Please check the card and tap Confirm."),
  });

  const hasPendingConfirmation = pendingActions.some(
    (item) => item.status === "pending",
  );

  const voice = useAgentVoice({
    agentId: "echo",
    manifestLanguages: echoAgent?.languages,
    isStreaming,
    hasPendingConfirmation,
    onInterimTranscript: (text) => setInputText(text),
    onFinalTranscript: (text) => {
      setInputText("");
      handleEchoInputRef.current(text);
    },
  });

  speakReplyRef.current = voice.speakReply;
  speakStreamRef.current = voice.speakStreamSentence;

  handleEchoInputRef.current = (rawText: string) => {
    const trimmed = rawText.trim();

    if (!trimmed) {
      return;
    }

    const cmd = parseGlobalVoiceCommand(trimmed, "home");

    if (cmd && onVoiceCommand) {
      if (
        cmd.spokenConfirmation &&
        (cmd.type !== "open_agent" || !cmd.forwardText)
      ) {
        speakReplyRef.current(cmd.spokenConfirmation);
      }

      onVoiceCommand(cmd);
      return;
    }

    void sendMessage(trimmed);
  };

  const homeGreetedRef = useRef(false);

  useEffect(() => {
    if (homeGreetedRef.current || voice.isMuted) {
      return;
    }

    homeGreetedRef.current = true;

    const first = userName?.trim().split(/\s+/)[0] ?? null;

    const greetingSpeech = pickAgentGreeting(
      "echo",
      first,
      "Echo",
      voice.voiceLang,
      voiceGreetingSeed,
    );

    speakReplyRef.current(greetingSpeech);

    if (!hasUserTapped() && typeof window !== "undefined") {
      const retryOnTap = () => {
        markUserTapped();
        window.removeEventListener("pointerdown", retryOnTap, true);

        if (!voice.isSpeaking && !voice.isMuted) {
          speakReplyRef.current(greetingSpeech);
        }
      };

      window.addEventListener("pointerdown", retryOnTap, {
        capture: true,
        once: true,
      });

      return () => {
        window.removeEventListener("pointerdown", retryOnTap, true);
      };
    }
  }, [
    userName,
    voice.isMuted,
    voice.isSpeaking,
    voice.voiceLang,
    voiceGreetingSeed,
  ]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTimeCtx(getLocalTimeContext());
    }, 30_000);

    return () => window.clearInterval(timer);
  }, []);

  const dynamicCopy = useMemo(
    () => pickDynamicHomeCopy(userName, timeCtx.period, greetingSeed),
    [greetingSeed, timeCtx.period, userName],
  );

  useEffect(() => {
    if (messages.length > 0 || pendingActions.length > 0) {
      messagesEndRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "end",
      });
    }
  }, [messages, pendingActions, isStreaming]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmed = inputText.trim();

    if (!trimmed || isStreaming) {
      return;
    }

    voice.interruptSpeech();
    setInputText("");
    handleEchoInputRef.current(trimmed);
  }

  const orbState: OrbState = voice.isListening
    ? "listening"
    : waitingFirstToken || resolvingActionId !== null
      ? "thinking"
      : voice.isSpeaking
        ? "speaking"
        : "idle";

  const suggestions =
    echoAgent?.suggestions.slice(0, 3) ?? DEFAULT_HOME_SUGGESTIONS;

  return (
    <div className="flex flex-1 flex-col justify-center gap-12">
      {/* Centered Hub Orb + Dynamic Greeting */}
      <section className="mx-auto flex w-full max-w-4xl flex-col items-center pt-2 text-center">
        <Orb
          variant="hub"
          state={orbState}
          intensity={voice.voiceLevel}
          size="lg"
          className="mb-7"
        />

        <h2 className="font-display max-w-3xl text-4xl font-extrabold leading-[1.12] tracking-tight text-[var(--text)] sm:text-5xl">
          {dynamicCopy.headline}
        </h2>

        <p className="mt-4 max-w-2xl text-base leading-relaxed text-[var(--text-muted)] sm:text-lg">
          {dynamicCopy.subtitle}
        </p>

        {missingAgentId && !agentsLoading && (
          <p className="mt-5 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-5 py-2.5 text-sm text-amber-300 sm:text-base">
            Assistant &ldquo;{missingAgentId}&rdquo; was not found.
          </p>
        )}
      </section>

      {/* Direct Home Chat (Echo) */}
      <section className="mx-auto w-full max-w-4xl">
        <div className="theme-transition rounded-3xl border border-[var(--border)] bg-[var(--surface)]/85 p-5 shadow-lg backdrop-blur-xl sm:p-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full"
                style={{
                  background:
                    "linear-gradient(135deg, var(--brand-1), var(--brand-3))",
                }}
              />

              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--text-muted)]">
                Woicly
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setMemoryOpen((prev) => !prev);
                  setHistoryOpen(false);
                }}
                className="theme-transition inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg)]/70 px-3.5 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-2)]"
              >
                <span>Memory</span>
              </button>

              {conversations.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setHistoryOpen((prev) => !prev);
                    setMemoryOpen(false);
                  }}
                  className="theme-transition inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg)]/70 px-3.5 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-2)]"
                >
                  <span>Chats</span>
                  <span
                    className="rounded-full px-1.5 py-0.5 text-[11px]"
                    style={{
                      color: "var(--accent-2)",
                      backgroundColor:
                        "color-mix(in srgb, var(--brand-1) 20%, transparent)",
                    }}
                  >
                    {conversations.length}
                  </span>
                </button>
              )}

              {(messages.length > 0 || activeConversationId !== null) && (
                <button
                  type="button"
                  onClick={() => {
                    startNewChat();
                    setHistoryOpen(false);
                  }}
                  disabled={isStreaming}
                  className="theme-transition inline-flex min-h-9 cursor-pointer items-center rounded-full px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:opacity-95 disabled:cursor-default disabled:opacity-40"
                  style={{
                    background:
                      "linear-gradient(135deg, var(--brand-1), var(--brand-3))",
                  }}
                >
                  + New chat
                </button>
              )}
            </div>
          </div>

          {memoryOpen && <MemoryPanel agentId="echo" agentName="Woicly" />}

          {historyOpen && (
            <div className="mb-4">
              <ConversationListPanel
                agentName="Woicly"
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

          {/* Suggestion Chips or Messages */}
          {loadingMessages ? (
            <div className="py-10 text-center text-base text-[var(--text-muted)]">
              Loading conversation...
            </div>
          ) : messages.length === 0 && pendingActions.length === 0 ? (
            <div className="mb-5 flex flex-wrap items-center justify-center gap-2.5 pt-2">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  disabled={isStreaming}
                  onClick={() => void sendMessage(suggestion)}
                  className="theme-transition min-h-11 cursor-pointer rounded-full border border-[var(--border)] bg-[var(--bg)]/75 px-5 py-2 text-sm font-medium text-[var(--text)] hover:-translate-y-0.5 hover:border-white/25 disabled:cursor-default disabled:opacity-40 sm:text-base"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          ) : (
            <div className="mb-5 max-h-[460px] space-y-4 overflow-y-auto pr-1">
              <ChatMessageBubbles
                messages={messages}
                isStreaming={isStreaming}
                streamingBubbleId={streamingBubbleId}
                statusMessage={statusMessage}
              />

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

              <div ref={messagesEndRef} />
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-400/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-300"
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
            inputText={inputText}
            onInputChange={setInputText}
            onSubmit={handleSubmit}
            placeholder="Ask Woicly anything or tell me what to save..."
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
            accentGradient="linear-gradient(135deg, var(--brand-1), var(--brand-3))"
          />
        </div>
      </section>

      {/* Specialized Assistants Cards */}
      <section>
        <div className="mb-5 flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--text-muted)]">
            Your assistants
          </h3>

          {!agentsLoading && !agentsError && (
            <span className="text-xs text-[var(--text-muted)]">
              {specializedAgents.length} available
            </span>
          )}
        </div>

        {agentsLoading && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="h-32 animate-pulse rounded-3xl border border-[var(--border)] bg-[var(--surface)]"
              />
            ))}
          </div>
        )}

        {agentsError && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-5 text-sm text-rose-400"
          >
            {agentsError}
          </div>
        )}

        {!agentsLoading && !agentsError && specializedAgents.length === 0 && (
          <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--text-muted)]">
            No specialized assistants available yet.
          </div>
        )}

        {!agentsLoading && !agentsError && specializedAgents.length > 0 && (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {specializedAgents.map((agent, index) => {
              const agentSession = getSession(agent.id);
              const isWorking = agentSession.isStreaming;
              const isReady = !isWorking && agentSession.hasUnreadReply;

              // Keep My List's orb green regardless of its default agent theme.
              const isMyList =
                agent.id.toLowerCase().includes("todo") ||
                agent.id.toLowerCase().includes("list") ||
                agent.name.toLowerCase().includes("my list");

              const orbColors: [string, string] = isMyList
                ? ["#A8E6A1", "#43A66B"]
                : agent.gradient;

              const orbBackground = isMyList ? "#E8F7E9" : agent.orb;

              return (
                <button
                  key={agent.id}
                  type="button"
                  onClick={() => onSelectAgent(agent.id)}
                  className="stagger-item theme-transition group flex min-h-36 cursor-pointer items-start gap-4 rounded-3xl border p-6 text-left backdrop-blur-md hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] sm:p-7"
                  style={{
                    animationDelay: `${index * 70}ms`,
                    borderColor: isReady
                      ? `color-mix(in srgb, ${agent.accent} 65%, var(--border))`
                      : `color-mix(in srgb, ${agent.accent} 32%, var(--border))`,
                    background: `linear-gradient(145deg, color-mix(in srgb, ${agent.gradient[0]} 13%, var(--surface)), color-mix(in srgb, ${agent.gradient[1]} 7%, var(--surface)))`,
                    boxShadow: isReady
                      ? `0 14px 36px -14px ${agent.accent}`
                      : `0 12px 30px -20px ${agent.accent}`,
                  }}
                >
                  <Orb
                    size="sm"
                    state={isWorking ? "thinking" : "idle"}
                    colors={orbColors}
                    orbBackground={orbBackground}
                    className="mt-0.5"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <h4 className="font-display truncate text-lg font-bold text-[var(--text)]">
                          {agent.name}
                        </h4>

                        {agent.audienceTag && (
                          <span
                            className="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                            style={{
                              color: "white",
                              backgroundColor: agent.accent,
                            }}
                          >
                            {agent.audienceTag}
                          </span>
                        )}
                      </div>

                      {isWorking ? (
                        <span
                          className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                          style={{
                            color: agent.accent,
                            backgroundColor: `color-mix(in srgb, ${agent.accent} 16%, transparent)`,
                          }}
                        >
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 animate-pulse rounded-full"
                            style={{ backgroundColor: agent.accent }}
                          />
                          Thinking
                        </span>
                      ) : isReady ? (
                        <span
                          className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                          style={{
                            color: agent.accent,
                            backgroundColor: `color-mix(in srgb, ${agent.accent} 22%, transparent)`,
                          }}
                        >
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: agent.accent }}
                          />
                          Reply ready
                        </span>
                      ) : (
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-full transition-transform duration-300 group-hover:scale-125"
                          style={{
                            background: `linear-gradient(135deg, ${orbColors[0]}, ${orbColors[1]})`,
                            boxShadow: isMyList
                              ? "0 0 12px rgba(67, 166, 107, 0.4)"
                              : "none",
                          }}
                        />
                      )}
                    </div>

                    <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)] sm:text-[15px]">
                      {agent.tagline}
                    </p>

                    <div className="mt-4 flex flex-wrap items-center gap-1.5">
                      {agent.languages.map((lang) => (
                        <span
                          key={lang}
                          className="rounded-full border px-2.5 py-0.5 text-xs font-medium uppercase"
                          style={{
                            borderColor: `color-mix(in srgb, ${agent.accent} 28%, var(--border))`,
                            color: "var(--text-muted)",
                            backgroundColor: `color-mix(in srgb, ${agent.accent} 10%, transparent)`,
                          }}
                        >
                          {lang}
                        </span>
                      ))}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
