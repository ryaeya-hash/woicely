import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { ChatMessage, ConversationSummary } from "../lib/chat";

const AGENT_LINK_REGEX =
  /\[([^\]]+)\]\((\/app\/agents\/[a-z0-9][a-z0-9_-]*)\)|(\/app\/agents\/[a-z0-9][a-z0-9_-]*)/gi;

const THINKING_PHRASES = [
  "Tuning in...",
  "Weaving thoughts...",
  "Connecting dots...",
  "Shaping reply...",
  "Almost there...",
];

const RETRY_PHRASES = [
  "Still working on it...",
  "Finding a faster path...",
  "Holding your spot...",
  "Almost ready...",
];

/**
 * Render assistant text with clickable pills for any /app/agents/<id> links.
 */
export function renderChatMessageContent(content: string): ReactNode {
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  AGENT_LINK_REGEX.lastIndex = 0;
  while ((match = AGENT_LINK_REGEX.exec(content)) !== null) {
    if (match.index > lastIndex) {
      parts.push(content.slice(lastIndex, match.index));
    }
    const label = match[1] ?? `Open ${match[3].split("/").pop()}`;
    const route = (match[2] ?? match[3]).toLowerCase();
    parts.push(
      <Link
        key={`${match.index}-${route}`}
        to={route}
        className="mx-0.5 my-0.5 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-white shadow-xs transition-transform hover:-translate-y-0.5"
        style={{
          background: "linear-gradient(135deg, var(--accent), var(--accent-2))",
        }}
      >
        <span>{label}</span>
        <span aria-hidden="true">→</span>
      </Link>,
    );
    lastIndex = AGENT_LINK_REGEX.lastIndex;
  }

  if (lastIndex < content.length) {
    parts.push(content.slice(lastIndex));
  }
  return parts.length > 0 ? parts : content;
}

/**
 * Disintegrated particle cursor displayed while waiting for the first streamed token.
 */
function DisintegratedCursor() {
  return (
    <span
      aria-hidden="true"
      className="relative ml-2.5 inline-flex h-5 w-7 items-center justify-center align-middle"
    >
      <span
        className="cursor-frag-1 absolute h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: "var(--accent)" }}
      />
      <span
        className="cursor-frag-2 absolute h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: "var(--accent-2)" }}
      />
      <span
        className="cursor-frag-3 absolute h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: "var(--accent)" }}
      />
      <span
        className="cursor-frag-4 absolute h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: "var(--accent-2)" }}
      />
      <span
        className="cursor-frag-5 absolute h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: "var(--accent)" }}
      />
      <span
        className="cursor-frag-6 absolute h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: "var(--accent-2)" }}
      />
    </span>
  );
}

interface ChatMessageBubblesProps {
  messages: ChatMessage[];
  isStreaming: boolean;
  streamingBubbleId: string | null;
  statusMessage?: string | null;
}

/**
 * Shared user and assistant message bubbles with disintegrated thinking cursor
 * that reassembles once the reply begins printing.
 */
export function ChatMessageBubbles({
  messages,
  isStreaming,
  streamingBubbleId,
  statusMessage,
}: ChatMessageBubblesProps) {
  const [phraseIndex, setPhraseIndex] = useState(0);
  const [copiedId, setCopiedId] = useState<string | number | null>(null);
  const isWaitingForFirstToken =
    isStreaming &&
    messages.some((m) => m.id === streamingBubbleId && !m.content);

  async function handleCopyMessage(id: string | number, text: string) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const helper = document.createElement("textarea");
        helper.value = text;
        helper.style.position = "fixed";
        helper.style.opacity = "0";
        document.body.appendChild(helper);
        helper.select();
        document.execCommand("copy");
        document.body.removeChild(helper);
      }
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((current) => (current === id ? null : current));
      }, 1800);
    } catch {
      // Ignore clipboard write restrictions
    }
  }

  useEffect(() => {
    if (!isWaitingForFirstToken) {
      setPhraseIndex(0);
      return;
    }
    const timer = window.setInterval(() => {
      setPhraseIndex((prev) => prev + 1);
    }, 1700);
    return () => window.clearInterval(timer);
  }, [isWaitingForFirstToken]);

  const activePhrases = statusMessage ? RETRY_PHRASES : THINKING_PHRASES;
  const activeThinkingText = activePhrases[phraseIndex % activePhrases.length];

  return (
    <>
      {messages.map((msg) => {
        const isUser = msg.role === "user";
        const isActivelyPrinting =
          !isUser && isStreaming && msg.id === streamingBubbleId;
        const isThinkingEmpty = isActivelyPrinting && !msg.content;
        const showCopyButton = !isThinkingEmpty && !isActivelyPrinting && Boolean(msg.content.trim());

        return (
          <div
            key={msg.id}
            className={`group flex flex-col ${isUser ? "items-end" : "items-start"}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-5 py-3.5 text-[15px] leading-relaxed whitespace-pre-wrap sm:max-w-[78%] sm:text-base ${
                isUser
                  ? "rounded-br-md text-white shadow-sm"
                  : "rounded-bl-md border border-[var(--border)] bg-[var(--bg)]/75 text-[var(--text)] backdrop-blur-md"
              }`}
              style={
                isUser
                  ? {
                      background:
                        "linear-gradient(135deg, var(--accent), var(--accent-2))",
                    }
                  : undefined
              }
            >
              {isThinkingEmpty ? (
                <span className="inline-flex items-center text-sm font-medium text-[var(--text-muted)]">
                  <span>{activeThinkingText}</span>
                  <DisintegratedCursor />
                </span>
              ) : (
                <>
                  {isUser ? msg.content : renderChatMessageContent(msg.content)}
                  {isActivelyPrinting && (
                    <span
                      aria-hidden="true"
                      className="cursor-reassemble ml-1 inline-block h-4 w-1 animate-pulse rounded-xs align-middle"
                      style={{ backgroundColor: "var(--accent)" }}
                    />
                  )}
                </>
              )}
            </div>

            {showCopyButton && (
              <button
                type="button"
                onClick={() => void handleCopyMessage(msg.id, msg.content)}
                aria-label="Copy message"
                className="mt-1 inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)] opacity-75 transition-opacity hover:bg-[var(--surface-2)] hover:text-[var(--text)] hover:opacity-100 sm:opacity-60 sm:group-hover:opacity-100"
              >
                {copiedId === msg.id ? (
                  <>
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      className="h-3.5 w-3.5 text-emerald-400"
                    >
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                    <span className="text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      className="h-3.5 w-3.5"
                    >
                      <rect x="9" y="9" width="13" height="13" rx="2" />
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                    </svg>
                    <span>Copy</span>
                  </>
                )}
              </button>
            )}
          </div>
        );
      })}
    </>
  );
}

interface ConversationListPanelProps {
  agentName: string;
  conversations: ConversationSummary[];
  activeConversationId: number | null;
  historyLoading: boolean;
  isStreaming: boolean;
  onSelect: (conversationId: number) => void;
  onDelete: (conversationId: number) => void;
}

/**
 * Shared saved conversations panel with select and delete actions.
 */
export function ConversationListPanel({
  agentName,
  conversations,
  activeConversationId,
  historyLoading,
  isStreaming,
  onSelect,
  onDelete,
}: ConversationListPanelProps) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg)]/85 p-3.5 backdrop-blur-md">
      <div className="mb-2 flex items-center justify-between px-1">
        <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--text-muted)]">
          Saved Conversations
        </span>
        {historyLoading && (
          <span className="text-xs text-[var(--text-muted)]">Loading...</span>
        )}
      </div>

      {!historyLoading && conversations.length === 0 ? (
        <p className="px-2 py-2 text-xs text-[var(--text-muted)]">
          No saved conversations with {agentName} yet.
        </p>
      ) : (
        <ul className="max-h-48 space-y-1 overflow-y-auto">
          {conversations.map((conv) => {
            const isActive = conv.id === activeConversationId;
            return (
              <li
                key={conv.id}
                className="flex items-center justify-between gap-2 rounded-xl px-2 py-1"
                style={
                  isActive
                    ? {
                        backgroundColor:
                          "color-mix(in srgb, var(--accent) 14%, transparent)",
                      }
                    : undefined
                }
              >
                <button
                  type="button"
                  onClick={() => onSelect(conv.id)}
                  disabled={isStreaming}
                  className="min-h-9 flex-1 cursor-pointer truncate text-left text-sm text-[var(--text)] hover:opacity-85 disabled:cursor-default disabled:opacity-45"
                >
                  {conv.title}
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(conv.id)}
                  disabled={isStreaming}
                  aria-label={`Delete conversation ${conv.title}`}
                  title="Delete conversation"
                  className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-rose-500/15 hover:text-rose-400 disabled:cursor-default disabled:opacity-40"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    className="h-4 w-4"
                  >
                    <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
                  </svg>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
