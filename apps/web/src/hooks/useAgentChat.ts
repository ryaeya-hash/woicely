import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getToken } from "../lib/auth";
import {
  deleteConversation,
  fetchConversationDetail,
  fetchConversations,
  streamChatMessage,
  type ChatDonePayload,
  type ChatMessage,
  type ConversationSummary,
} from "../lib/chat";

interface UseAgentChatOptions {
  agentId: string;
  /** When true, automatically loads the most recent conversation on mount/agent change. */
  autoLoadLatest?: boolean;
}

/**
 * Shared stateful hook for SSE chat streaming, typewriter output smoothing,
 * and per-user conversation history for any agent (including Echo on Home).
 */
export function useAgentChat({
  agentId,
  autoLoadLatest = true,
}: UseAgentChatOptions) {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [activeConversationId, setActiveConversationId] = useState<number | null>(
    null,
  );
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [isStreaming, setIsStreaming] = useState(false);
  const [waitingFirstToken, setWaitingFirstToken] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [streamingBubbleId, setStreamingBubbleId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [failedPrompt, setFailedPrompt] = useState<string | null>(null);

  const streamAbortRef = useRef<AbortController | null>(null);
  const printTimerRef = useRef<number | null>(null);

  const stopTypewriter = useCallback(() => {
    if (printTimerRef.current !== null) {
      window.clearInterval(printTimerRef.current);
      printTimerRef.current = null;
    }
  }, []);

  const handleAuthFailureIfCleared = useCallback(() => {
    if (!getToken()) {
      logout();
      navigate("/login", { replace: true });
      return true;
    }
    return false;
  }, [logout, navigate]);

  useEffect(() => {
    streamAbortRef.current?.abort();
    stopTypewriter();
    setActiveConversationId(null);
    setMessages([]);
    setErrorMessage(null);
    setFailedPrompt(null);
    setIsStreaming(false);
    setWaitingFirstToken(false);
    setStatusMessage(null);
    setStreamingBubbleId(null);
    setHistoryLoading(true);

    const token = getToken();
    if (!token) {
      logout();
      navigate("/login", { replace: true });
      return;
    }

    const controller = new AbortController();

    async function loadAgentConversations() {
      try {
        const list = await fetchConversations(token!, agentId, controller.signal);
        if (controller.signal.aborted) {
          return;
        }
        setConversations(list);

        if (autoLoadLatest && list.length > 0) {
          setLoadingMessages(true);
          const detail = await fetchConversationDetail(
            token!,
            list[0].id,
            controller.signal,
          );
          if (!controller.signal.aborted) {
            setActiveConversationId(detail.id);
            setMessages(detail.messages);
          }
        }
      } catch (err) {
        if (controller.signal.aborted) {
          return;
        }
        if (handleAuthFailureIfCleared()) {
          return;
        }
        setErrorMessage(
          err instanceof Error ? err.message : "Unable to load chat history.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setHistoryLoading(false);
          setLoadingMessages(false);
        }
      }
    }

    void loadAgentConversations();
    return () => {
      controller.abort();
      streamAbortRef.current?.abort();
      stopTypewriter();
    };
  }, [
    agentId,
    autoLoadLatest,
    handleAuthFailureIfCleared,
    logout,
    navigate,
    stopTypewriter,
  ]);

  const selectConversation = useCallback(
    async (conversationId: number) => {
      if (isStreaming) {
        return false;
      }
      const token = getToken();
      if (!token) {
        logout();
        navigate("/login", { replace: true });
        return false;
      }

      setErrorMessage(null);
      setFailedPrompt(null);
      setLoadingMessages(true);
      try {
        const detail = await fetchConversationDetail(token, conversationId);
        setActiveConversationId(detail.id);
        setMessages(detail.messages);
        return true;
      } catch (err) {
        if (handleAuthFailureIfCleared()) {
          return false;
        }
        setErrorMessage(
          err instanceof Error ? err.message : "Unable to open conversation.",
        );
        return false;
      } finally {
        setLoadingMessages(false);
      }
    },
    [handleAuthFailureIfCleared, isStreaming, logout, navigate],
  );

  const startNewChat = useCallback(() => {
    if (isStreaming) {
      return;
    }
    setActiveConversationId(null);
    setMessages([]);
    setErrorMessage(null);
    setFailedPrompt(null);
  }, [isStreaming]);

  const removeConversation = useCallback(
    async (conversationId: number) => {
      if (isStreaming) {
        return;
      }
      const token = getToken();
      if (!token) {
        logout();
        navigate("/login", { replace: true });
        return;
      }

      try {
        await deleteConversation(token, conversationId);
        setConversations((prev) =>
          prev.filter((item) => item.id !== conversationId),
        );
        if (activeConversationId === conversationId) {
          setActiveConversationId(null);
          setMessages([]);
        }
      } catch (err) {
        if (handleAuthFailureIfCleared()) {
          return;
        }
        setErrorMessage(
          err instanceof Error ? err.message : "Unable to delete conversation.",
        );
      }
    },
    [
      activeConversationId,
      handleAuthFailureIfCleared,
      isStreaming,
      logout,
      navigate,
    ],
  );

  const sendMessage = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || isStreaming) {
        return false;
      }

      const token = getToken();
      if (!token) {
        logout();
        navigate("/login", { replace: true });
        return false;
      }

      setErrorMessage(null);
      setFailedPrompt(null);
      setIsStreaming(true);
      setWaitingFirstToken(true);
      setStatusMessage(null);

      const tempUserId = `temp-user-${Date.now()}`;
      const tempAssistantId = `temp-assistant-${Date.now()}`;
      setStreamingBubbleId(tempAssistantId);

      setMessages((prev) => [
        ...prev,
        { id: tempUserId, role: "user", content: trimmed },
        { id: tempAssistantId, role: "assistant", content: "" },
      ]);

      const controller = new AbortController();
      streamAbortRef.current = controller;

      let targetText = "";
      let displayedLen = 0;
      let streamDonePayload: ChatDonePayload | null = null;
      const reduceMotion = window.matchMedia?.(
        "(prefers-reduced-motion: reduce)",
      ).matches;

      const finalizePrintedMessage = (payload: ChatDonePayload) => {
        stopTypewriter();
        setActiveConversationId(payload.conversation.id);
        setMessages((prev) =>
          prev.map((msg) => {
            if (msg.id === tempUserId) {
              return payload.user_message;
            }
            if (msg.id === tempAssistantId) {
              return payload.assistant_message;
            }
            return msg;
          }),
        );
        setConversations((prev) => {
          const withoutCurrent = prev.filter(
            (item) => item.id !== payload.conversation.id,
          );
          return [payload.conversation, ...withoutCurrent];
        });
        setStreamingBubbleId(null);
        setIsStreaming(false);
        setWaitingFirstToken(false);
        setStatusMessage(null);
      };

      if (!reduceMotion) {
        stopTypewriter();
        printTimerRef.current = window.setInterval(() => {
          if (controller.signal.aborted) {
            stopTypewriter();
            return;
          }
          if (displayedLen < targetText.length) {
            const backlog = targetText.length - displayedLen;
            const step = backlog > 140 ? 6 : backlog > 50 ? 3 : 2;
            displayedLen = Math.min(targetText.length, displayedLen + step);
            const nextSlice = targetText.slice(0, displayedLen);
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === tempAssistantId
                  ? { ...msg, content: nextSlice }
                  : msg,
              ),
            );
            return;
          }
          if (streamDonePayload) {
            finalizePrintedMessage(streamDonePayload);
          }
        }, 20);
      }

      try {
        await streamChatMessage({
          token,
          agentId,
          conversationId: activeConversationId,
          message: trimmed,
          signal: controller.signal,
          onMeta: (meta) => {
            setActiveConversationId(meta.conversation_id);
          },
          onStatus: (status) => {
            setWaitingFirstToken(true);
            setStatusMessage(
              status === "still working" ? "Still working..." : status,
            );
          },
          onDelta: (chunk) => {
            setWaitingFirstToken(false);
            setStatusMessage(null);
            targetText += chunk;
            if (reduceMotion) {
              displayedLen = targetText.length;
              const snapshot = targetText;
              setMessages((prev) =>
                prev.map((msg) =>
                  msg.id === tempAssistantId
                    ? { ...msg, content: snapshot }
                    : msg,
                ),
              );
            }
          },
          onDone: (payload) => {
            streamDonePayload = payload;
            targetText = payload.assistant_message.content;
            if (reduceMotion || displayedLen >= targetText.length) {
              finalizePrintedMessage(payload);
            }
          },
        });
        return true;
      } catch (err) {
        stopTypewriter();
        if (controller.signal.aborted) {
          return false;
        }
        if (handleAuthFailureIfCleared()) {
          return false;
        }
        setMessages((prev) =>
          prev.filter(
            (msg) => msg.id !== tempUserId && msg.id !== tempAssistantId,
          ),
        );
        setFailedPrompt(trimmed);
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Something went wrong. Please retry.",
        );
        setStreamingBubbleId(null);
        setIsStreaming(false);
        setWaitingFirstToken(false);
        setStatusMessage(null);
        return false;
      }
    },
    [
      activeConversationId,
      agentId,
      handleAuthFailureIfCleared,
      isStreaming,
      logout,
      navigate,
      stopTypewriter,
    ],
  );

  return {
    conversations,
    historyLoading,
    activeConversationId,
    messages,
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
  };
}
