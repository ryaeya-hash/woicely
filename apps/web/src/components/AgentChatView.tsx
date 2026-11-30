import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAgentChat } from "../hooks/useAgentChat";
import { useAgentVoice } from "../hooks/useAgentVoice";
import type { AgentSummary } from "../lib/auth";
import { hasUserTapped, markUserTapped } from "../voice";
import { AgentDataSlot, hasAgentDataPanel } from "./AgentDataSlot";
import {
  ChatMessageBubbles,
  ConversationListPanel,
} from "./ChatMessageList";
import { ChatVoiceComposer } from "./ChatVoiceComposer";
import { ConfirmActionCard } from "./ConfirmActionCard";
import { MemoryPanel } from "./MemoryPanel";
import { Orb, type OrbState } from "./Orb";

interface AgentChatViewProps {
  agent: AgentSummary;
  userName?: string | null;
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
export function AgentChatView({ agent, userName }: AgentChatViewProps) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"chat" | "data">("chat");
  const [inputText, setInputText] = useState("");
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const spokenGreetingKeyRef = useRef<string | null>(null);
  const speakReplyRef = useRef<(text: string) => void>(() => {});
  const speakStreamRef = useRef<(sentence: string, isFirst: boolean) => void>(
    () => {},
  );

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
    agentId: agent.id,
    autoLoadLatest: true,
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
    agentId: agent.id,
    manifestLanguages: agent.languages,
    voiceConfig: agent.voice,
    isStreaming,
    hasPendingConfirmation,
    onInterimTranscript: (text) => setInputText(text),
    onFinalTranscript: (text) => {
      setInputText("");
      void sendMessage(text);
    },
  });

  speakReplyRef.current = voice.speakReply;
  speakStreamRef.current = voice.speakStreamSentence;

  const firstName = extractFirstName(userName);
  const personalGreeting = firstName
    ? `Hi ${firstName}, how are you?`
    : "Hi there, how are you?";
  const fullSpokenGreeting = `${personalGreeting} ${agent.greeting}`;
  const showDataTab = hasAgentDataPanel(agent.id);

  useEffect(() => {
    setHistoryOpen(false);
    setMemoryOpen(false);
    setActiveTab("chat");
    setInputText("");
    spokenGreetingKeyRef.current = null;
  }, [agent.id]);

  useEffect(() => {
    if (
      loadingMessages ||
      messages.length > 0 ||
      pendingActions.length > 0 ||
      voice.isMuted ||
      !hasUserTapped()
    ) {
      return;
    }
    const greetingKey = `${agent.id}:${activeConversationId ?? "new"}`;
    if (spokenGreetingKeyRef.current === greetingKey) {
      return;
    }
    spokenGreetingKeyRef.current = greetingKey;
    speakReplyRef.current(fullSpokenGreeting);
  }, [
    activeConversationId,
    agent.id,
    fullSpokenGreeting,
    loadingMessages,
    messages.length,
    pendingActions.length,
    voice.isMuted,
  ]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, pendingActions, isStreaming]);

  function handleHearGreeting() {
    markUserTapped();
    voice.interruptSpeech();
    voice.speakReply(fullSpokenGreeting);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || isStreaming) {
      return;
    }
    voice.interruptSpeech();
    setInputText("");
    void sendMessage(trimmed);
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
              intensity={voice.voiceLevel}
              size="md"
              className="!h-20 !w-20 sm:!h-24 sm:!w-24"
            />
            <div className="min-w-0">
              <h2 className="font-display text-3xl font-extrabold tracking-tight text-[var(--text)] sm:text-4xl">
                {agent.name}
              </h2>
              <p className="mt-1.5 text-base text-[var(--text-muted)]">
                {agent.tagline}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {agent.languages.map((lang) => (
                  <span
                    key={lang}
                    className="theme-transition rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase"
                    style={{
                      color: "var(--accent)",
                      backgroundColor:
                        "color-mix(in srgb, var(--accent) 14%, transparent)",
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
              className="theme-transition inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg)]/70 px-4 py-2 text-xs font-semibold text-[var(--text)] backdrop-blur-md hover:bg-[var(--surface-2)]"
            >
              <span>Memory</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setHistoryOpen((prev) => !prev);
                setMemoryOpen(false);
              }}
              className="theme-transition inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg)]/70 px-4 py-2 text-xs font-semibold text-[var(--text)] backdrop-blur-md hover:bg-[var(--surface-2)]"
            >
              <span>Chats</span>
              <span
                className="rounded-full px-1.5 py-0.5 text-[11px]"
                style={{
                  color: "var(--accent)",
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
              className="theme-transition inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95 disabled:cursor-default disabled:opacity-40"
              style={{
                background:
                  "linear-gradient(135deg, var(--accent), var(--accent-2))",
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

      {/* Chat Messages / Fixed Data Slot Container */}
      <section
        className="theme-transition flex min-h-[440px] flex-1 flex-col justify-between rounded-3xl border bg-[var(--surface)]/85 p-5 backdrop-blur-xl sm:p-8"
        style={{
          borderColor: "color-mix(in srgb, var(--accent) 24%, var(--border))",
        }}
      >
        {showDataTab && (
          <div className="mb-4 flex items-center gap-2 border-b border-[var(--border)] pb-3">
            <button
              type="button"
              onClick={() => setActiveTab("chat")}
              className={`theme-transition cursor-pointer rounded-full px-4 py-1.5 text-xs font-semibold ${
                activeTab === "chat"
                  ? "text-white"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
              style={
                activeTab === "chat"
                  ? {
                      background:
                        "linear-gradient(135deg, var(--accent), var(--accent-2))",
                    }
                  : undefined
              }
            >
              Chat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("data")}
              className={`theme-transition cursor-pointer rounded-full px-4 py-1.5 text-xs font-semibold ${
                activeTab === "data"
                  ? "text-white"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
              style={
                activeTab === "data"
                  ? {
                      background:
                        "linear-gradient(135deg, var(--accent), var(--accent-2))",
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
                  className="max-w-lg text-base text-[var(--text-muted)] sm:text-lg"
                >
                  {agent.greeting}
                </p>
                <button
                  type="button"
                  onClick={handleHearGreeting}
                  aria-label="Hear greeting"
                  className="theme-transition inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg)]/80 px-3.5 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-3.5 w-3.5"
                    style={{ color: "var(--accent)" }}
                  >
                    <path d="M11 5 6 9H2v6h4l5 4V5Z" />
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                  </svg>
                  <span>Hear it</span>
                </button>
              </div>

              <div className="mt-7 flex max-w-2xl flex-wrap items-center justify-center gap-3">
                {agent.suggestions.slice(0, 3).map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    disabled={isStreaming}
                    onClick={() => {
                      markUserTapped();
                      voice.interruptSpeech();
                      void sendMessage(suggestion);
                    }}
                    className="theme-transition min-h-12 cursor-pointer rounded-full border px-5 py-2.5 text-sm font-medium text-[var(--text)] hover:-translate-y-0.5 disabled:cursor-default disabled:opacity-40 sm:text-base"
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
