import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAgentChat } from "../hooks/useAgentChat";
import type { AgentSummary } from "../lib/auth";
import {
  ChatMessageBubbles,
  ConversationListPanel,
} from "./ChatMessageList";
import { ConfirmActionCard } from "./ConfirmActionCard";
import { Orb, type OrbState } from "./Orb";

interface AgentChatViewProps {
  agent: AgentSummary;
}

/**
 * Interactive chat workspace for a specialized agent at /app/agents/:id.
 */
export function AgentChatView({ agent }: AgentChatViewProps) {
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
    confirmPendingAction,
    cancelPendingAction,
  } = useAgentChat({ agentId: agent.id, autoLoadLatest: true });

  const [historyOpen, setHistoryOpen] = useState(false);
  const [inputText, setInputText] = useState("");
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setHistoryOpen(false);
    setInputText("");
  }, [agent.id]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, pendingActions, isStreaming]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || isStreaming) {
      return;
    }
    setInputText("");
    void sendMessage(trimmed);
  }

  const orbState: OrbState =
    waitingFirstToken || resolvingActionId !== null ? "thinking" : "idle";

  return (
    <div className="flex flex-1 flex-col gap-6">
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
              onClick={() => setHistoryOpen((prev) => !prev)}
              className="theme-transition inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)]/70 px-3.5 py-2 text-xs font-semibold text-[var(--text)] backdrop-blur-md hover:bg-[var(--surface-2)]"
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
              className="theme-transition inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95 disabled:cursor-default disabled:opacity-40"
              style={{
                background:
                  "linear-gradient(135deg, var(--accent), var(--accent-2))",
              }}
            >
              <span>+ New chat</span>
            </button>
          </div>
        </div>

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

      {/* Chat Messages Container */}
      <section
        className="theme-transition flex min-h-[440px] flex-1 flex-col justify-between rounded-3xl border bg-[var(--surface)]/85 p-5 backdrop-blur-xl sm:p-8"
        style={{
          borderColor: "color-mix(in srgb, var(--accent) 24%, var(--border))",
        }}
      >
        <div className="flex-1 space-y-4 overflow-y-auto pr-1">
          {loadingMessages ? (
            <div className="flex h-52 items-center justify-center text-base text-[var(--text-muted)]">
              Loading conversation...
            </div>
          ) : messages.length === 0 && pendingActions.length === 0 ? (
            <div className="flex min-h-[280px] flex-col items-center justify-center px-2 py-8 text-center">
              <p className="font-display max-w-lg text-2xl font-bold text-[var(--text)] sm:text-3xl">
                {agent.greeting}
              </p>
              <div className="mt-7 flex max-w-2xl flex-wrap items-center justify-center gap-3">
                {agent.suggestions.slice(0, 3).map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    disabled={isStreaming}
                    onClick={() => void sendMessage(suggestion)}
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

        {/* Composer */}
        <form onSubmit={handleSubmit} className="mt-5 flex items-center gap-3">
          <input
            type="text"
            value={inputText}
            onChange={(event) => setInputText(event.target.value)}
            disabled={isStreaming}
            maxLength={2000}
            placeholder={`Message ${agent.name}...`}
            className="min-h-14 flex-1 rounded-2xl border border-[var(--border)] bg-[var(--bg)]/85 px-5 text-base text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none disabled:cursor-default disabled:opacity-45"
          />

          <button
            type="submit"
            disabled={isStreaming || !inputText.trim()}
            aria-label="Send message"
            title="Send message"
            className="theme-transition inline-flex h-14 w-14 shrink-0 cursor-pointer items-center justify-center rounded-full text-white shadow-sm hover:opacity-95 disabled:cursor-default disabled:opacity-35"
            style={{
              background:
                "linear-gradient(135deg, var(--accent), var(--accent-2))",
            }}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
            >
              <path d="M12 19V5" />
              <path d="m5 12 7-7 7 7" />
            </svg>
          </button>

          <button
            type="button"
            disabled
            aria-disabled="true"
            title="Voice is coming soon"
            aria-label="Voice is coming soon"
            className="inline-flex h-14 w-14 shrink-0 cursor-default items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg)]/50 text-[var(--text-muted)] opacity-35"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
            >
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <path d="M12 19v3" />
            </svg>
          </button>
        </form>
      </section>
    </div>
  );
}
