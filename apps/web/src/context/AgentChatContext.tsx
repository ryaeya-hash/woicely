import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "./AuthContext";
import { getToken } from "../lib/auth";
import {
  cancelAction,
  confirmAction,
  deleteConversation,
  fetchAction,
  fetchConversationDetail,
  fetchConversations,
  streamChatMessage,
  type ChatDonePayload,
  type ChatMessage,
  type ConversationSummary,
  type PendingAction,
} from "../lib/chat";

export interface AgentSessionState {
  conversations: ConversationSummary[];
  historyLoading: boolean;
  historyLoaded: boolean;
  activeConversationId: number | null;
  messages: ChatMessage[];
  pendingActions: PendingAction[];
  resolvingActionId: number | null;
  actionErrors: Record<number, string>;
  loadingMessages: boolean;
  isStreaming: boolean;
  waitingFirstToken: boolean;
  statusMessage: string | null;
  streamingBubbleId: string | null;
  errorMessage: string | null;
  failedPrompt: string | null;
  hasUnreadReply: boolean;
}

export interface AgentVoiceHooks {
  onAssistantReply?: (text: string) => void;
  onAssistantSentence?: (sentence: string, isFirstChunk: boolean) => void;
  onPendingActionProposed?: () => void;
}

interface AgentInternalRefs {
  abortController: AbortController | null;
  printTimer: number | null;
  tempAssistantId: string | null;
  partialText: string;
}

function createInitialSession(): AgentSessionState {
  return {
    conversations: [],
    historyLoading: false,
    historyLoaded: false,
    activeConversationId: null,
    messages: [],
    pendingActions: [],
    resolvingActionId: null,
    actionErrors: {},
    loadingMessages: false,
    isStreaming: false,
    waitingFirstToken: false,
    statusMessage: null,
    streamingBubbleId: null,
    errorMessage: null,
    failedPrompt: null,
    hasUnreadReply: false,
  };
}

interface AgentChatContextValue {
  sessions: Record<string, AgentSessionState>;
  activeViewingAgentId: string | null;
  getSession: (agentId: string) => AgentSessionState;
  ensureHistoryLoaded: (agentId: string, autoLoadLatest: boolean) => void;
  registerVoiceHooks: (agentId: string, hooks: AgentVoiceHooks) => () => void;
  selectConversation: (agentId: string, conversationId: number) => Promise<boolean>;
  startNewChat: (agentId: string) => void;
  removeConversation: (agentId: string, conversationId: number) => Promise<void>;
  sendMessage: (agentId: string, rawText: string) => Promise<boolean>;
  appendLocalTurn: (agentId: string, userText: string, assistantText: string) => void;
  stopStreaming: (agentId: string) => void;
  confirmPendingAction: (
    agentId: string,
    actionId: number,
    editedArguments?: Record<string, unknown>,
  ) => Promise<boolean>;
  cancelPendingAction: (agentId: string, actionId: number) => Promise<boolean>;
  markAgentRead: (agentId: string) => void;
}

const AgentChatContext = createContext<AgentChatContextValue | null>(null);

interface AgentChatProviderProps {
  activeViewingAgentId: string | null;
  children: ReactNode;
}

/**
 * Workspace-level background manager keeping every agent's conversations and
 * active SSE streams alive across tab/agent switches, with unread "Ready" alerts.
 */
export function AgentChatProvider({
  activeViewingAgentId,
  children,
}: AgentChatProviderProps) {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const [sessions, setSessions] = useState<Record<string, AgentSessionState>>({});
  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;

  const activeViewingAgentIdRef = useRef(activeViewingAgentId);
  activeViewingAgentIdRef.current = activeViewingAgentId;

  const internalRefsMap = useRef<Record<string, AgentInternalRefs>>({});
  const voiceHooksMap = useRef<Record<string, AgentVoiceHooks>>({});

  function getInternals(agentId: string): AgentInternalRefs {
    if (!internalRefsMap.current[agentId]) {
      internalRefsMap.current[agentId] = {
        abortController: null,
        printTimer: null,
        tempAssistantId: null,
        partialText: "",
      };
    }
    return internalRefsMap.current[agentId];
  }

  const updateSession = useCallback(
    (
      agentId: string,
      updater: (prev: AgentSessionState) => AgentSessionState,
    ) => {
      setSessions((prev) => {
        const current = prev[agentId] ?? createInitialSession();
        return { ...prev, [agentId]: updater(current) };
      });
    },
    [],
  );

  const stopTypewriter = useCallback((agentId: string) => {
    const refs = internalRefsMap.current[agentId];
    if (refs && refs.printTimer !== null) {
      window.clearInterval(refs.printTimer);
      refs.printTimer = null;
    }
  }, []);

  // Clear unread indicator immediately when user switches to view that agent.
  useEffect(() => {
    if (!activeViewingAgentId) {
      return;
    }
    updateSession(activeViewingAgentId, (s) =>
      s.hasUnreadReply ? { ...s, hasUnreadReply: false } : s,
    );
  }, [activeViewingAgentId, updateSession]);

  // Abort all streams only if the entire Hub shell unmounts (logout / leaving /app).
  useEffect(() => {
    return () => {
      for (const agentId of Object.keys(internalRefsMap.current)) {
        const refs = internalRefsMap.current[agentId];
        refs.abortController?.abort();
        if (refs.printTimer !== null) {
          window.clearInterval(refs.printTimer);
          refs.printTimer = null;
        }
      }
    };
  }, []);

  const handleAuthFailureIfCleared = useCallback(() => {
    if (!getToken()) {
      logout();
      navigate("/login", { replace: true });
      return true;
    }
    return false;
  }, [logout, navigate]);

  const registerVoiceHooks = useCallback(
    (agentId: string, hooks: AgentVoiceHooks) => {
      voiceHooksMap.current[agentId] = hooks;
      return () => {
        if (voiceHooksMap.current[agentId] === hooks) {
          delete voiceHooksMap.current[agentId];
        }
      };
    },
    [],
  );

  const ensureHistoryLoaded = useCallback(
    (agentId: string, autoLoadLatest: boolean) => {
      const existing = sessionsRef.current[agentId];
      if (existing && (existing.historyLoaded || existing.historyLoading)) {
        return;
      }

      const token = getToken();
      if (!token) {
        logout();
        navigate("/login", { replace: true });
        return;
      }

      updateSession(agentId, (s) => ({
        ...s,
        historyLoading: true,
        errorMessage: null,
      }));

      void (async () => {
        try {
          const list = await fetchConversations(token, agentId);
          updateSession(agentId, (s) => ({
            ...s,
            conversations: list,
            historyLoaded: true,
          }));

          const current = sessionsRef.current[agentId];
          if (
            autoLoadLatest &&
            list.length > 0 &&
            !current?.isStreaming &&
            (current?.messages.length ?? 0) === 0
          ) {
            updateSession(agentId, (s) => ({ ...s, loadingMessages: true }));
            const detail = await fetchConversationDetail(token, list[0].id);
            updateSession(agentId, (s) => {
              // Do not overwrite if user started chatting in this agent meanwhile.
              if (s.isStreaming || s.messages.length > 0) {
                return { ...s, loadingMessages: false };
              }
              return {
                ...s,
                activeConversationId: detail.id,
                messages: detail.messages,
                pendingActions: detail.pending_actions ?? [],
                actionErrors: {},
                loadingMessages: false,
              };
            });
          }
        } catch (err) {
          if (handleAuthFailureIfCleared()) {
            return;
          }
          updateSession(agentId, (s) => ({
            ...s,
            errorMessage:
              err instanceof Error ? err.message : "Unable to load chat history.",
          }));
        } finally {
          updateSession(agentId, (s) => ({
            ...s,
            historyLoading: false,
            loadingMessages: false,
            historyLoaded: true,
          }));
        }
      })();
    },
    [handleAuthFailureIfCleared, logout, navigate, updateSession],
  );

  const selectConversation = useCallback(
    async (agentId: string, conversationId: number) => {
      const current = sessionsRef.current[agentId];
      if (current?.isStreaming) {
        return false;
      }
      const token = getToken();
      if (!token) {
        logout();
        navigate("/login", { replace: true });
        return false;
      }

      updateSession(agentId, (s) => ({
        ...s,
        errorMessage: null,
        failedPrompt: null,
        loadingMessages: true,
      }));

      try {
        const detail = await fetchConversationDetail(token, conversationId);
        updateSession(agentId, (s) => ({
          ...s,
          activeConversationId: detail.id,
          messages: detail.messages,
          pendingActions: detail.pending_actions ?? [],
          actionErrors: {},
          loadingMessages: false,
          hasUnreadReply: false,
        }));
        return true;
      } catch (err) {
        if (handleAuthFailureIfCleared()) {
          return false;
        }
        updateSession(agentId, (s) => ({
          ...s,
          loadingMessages: false,
          errorMessage:
            err instanceof Error ? err.message : "Unable to open conversation.",
        }));
        return false;
      }
    },
    [handleAuthFailureIfCleared, logout, navigate, updateSession],
  );

  const startNewChat = useCallback(
    (agentId: string) => {
      const current = sessionsRef.current[agentId];
      if (current?.isStreaming) {
        return;
      }
      updateSession(agentId, (s) => ({
        ...s,
        activeConversationId: null,
        messages: [],
        pendingActions: [],
        actionErrors: {},
        errorMessage: null,
        failedPrompt: null,
        hasUnreadReply: false,
      }));
    },
    [updateSession],
  );

  const removeConversation = useCallback(
    async (agentId: string, conversationId: number) => {
      const current = sessionsRef.current[agentId];
      if (current?.isStreaming) {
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
        updateSession(agentId, (s) => {
          const nextConvs = s.conversations.filter(
            (item) => item.id !== conversationId,
          );
          if (s.activeConversationId === conversationId) {
            return {
              ...s,
              conversations: nextConvs,
              activeConversationId: null,
              messages: [],
              pendingActions: [],
              actionErrors: {},
            };
          }
          return { ...s, conversations: nextConvs };
        });
      } catch (err) {
        if (handleAuthFailureIfCleared()) {
          return;
        }
        updateSession(agentId, (s) => ({
          ...s,
          errorMessage:
            err instanceof Error ? err.message : "Unable to delete conversation.",
        }));
      }
    },
    [handleAuthFailureIfCleared, logout, navigate, updateSession],
  );

  const stopStreaming = useCallback(
    (agentId: string) => {
      const refs = getInternals(agentId);
      const targetId = refs.tempAssistantId;
      const partial = refs.partialText.trim();
      refs.abortController?.abort();
      stopTypewriter(agentId);

      updateSession(agentId, (s) => ({
        ...s,
        messages: targetId
          ? s.messages.flatMap((msg) => {
              if (msg.id !== targetId) {
                return [msg];
              }
              return partial ? [{ ...msg, content: partial }] : [];
            })
          : s.messages,
        streamingBubbleId: null,
        isStreaming: false,
        waitingFirstToken: false,
        statusMessage: null,
      }));

      refs.tempAssistantId = null;
      refs.partialText = "";
    },
    [stopTypewriter, updateSession],
  );

  const sendMessage = useCallback(
    async (agentId: string, rawText: string) => {
      const trimmed = rawText.trim();
      const existingSession = sessionsRef.current[agentId];
      if (!trimmed || existingSession?.isStreaming) {
        return false;
      }

      const token = getToken();
      if (!token) {
        logout();
        navigate("/login", { replace: true });
        return false;
      }

      const convIdAtStart = existingSession?.activeConversationId ?? null;
      const tempUserId = `temp-user-${Date.now()}-${Math.random()}`;
      const tempAssistantId = `temp-assistant-${Date.now()}-${Math.random()}`;

      const refs = getInternals(agentId);
      const controller = new AbortController();
      refs.abortController = controller;
      refs.tempAssistantId = tempAssistantId;
      refs.partialText = "";

      updateSession(agentId, (s) => ({
        ...s,
        errorMessage: null,
        failedPrompt: null,
        isStreaming: true,
        waitingFirstToken: true,
        statusMessage: null,
        streamingBubbleId: tempAssistantId,
        hasUnreadReply: false,
        messages: [
          ...s.messages,
          { id: tempUserId, role: "user", content: trimmed },
          { id: tempAssistantId, role: "assistant", content: "" },
        ],
      }));

      let targetText = "";
      let displayedLen = 0;
      let spokenCursor = 0;
      let emittedStreamSpeech = false;
      let streamDonePayload: ChatDonePayload | null = null;
      const reduceMotion = window.matchMedia?.(
        "(prefers-reduced-motion: reduce)",
      ).matches;

      const isCurrentlyViewed = () =>
        activeViewingAgentIdRef.current === agentId;

      const emitCompletedSentences = (flushAll = false) => {
        // Only speak aloud if user is still viewing this agent; otherwise notify cleanly.
        if (!isCurrentlyViewed()) {
          return;
        }
        const speakSentence = voiceHooksMap.current[agentId]?.onAssistantSentence;
        if (!speakSentence) {
          return;
        }
        while (spokenCursor < targetText.length) {
          const remaining = targetText.slice(spokenCursor);
          const match = /([.!?।](?=\s|$)|\n+)/.exec(remaining);
          if (!match) {
            break;
          }
          const cutLen = match.index + match[0].length;
          const sentence = remaining.slice(0, cutLen).trim();
          spokenCursor += cutLen;
          if (sentence) {
            speakSentence(sentence, !emittedStreamSpeech);
            emittedStreamSpeech = true;
          }
        }
        if (flushAll && spokenCursor < targetText.length) {
          const tail = targetText.slice(spokenCursor).trim();
          spokenCursor = targetText.length;
          if (tail) {
            speakSentence(tail, !emittedStreamSpeech);
            emittedStreamSpeech = true;
          }
        }
      };

      const finalizePrintedMessage = (payload: ChatDonePayload) => {
        stopTypewriter(agentId);
        refs.tempAssistantId = null;
        refs.partialText = "";
        const viewingNow = isCurrentlyViewed();

        updateSession(agentId, (s) => {
          const withoutCurrent = s.conversations.filter(
            (item) => item.id !== payload.conversation.id,
          );
          return {
            ...s,
            activeConversationId: payload.conversation.id,
            conversations: [payload.conversation, ...withoutCurrent],
            messages: s.messages.map((msg) => {
              if (msg.id === tempUserId) {
                return payload.user_message;
              }
              if (msg.id === tempAssistantId) {
                return payload.assistant_message;
              }
              return msg;
            }),
            streamingBubbleId: null,
            isStreaming: false,
            waitingFirstToken: false,
            statusMessage: null,
            hasUnreadReply: !viewingNow,
          };
        });

        if (viewingNow && !emittedStreamSpeech) {
          voiceHooksMap.current[agentId]?.onAssistantReply?.(
            payload.assistant_message.content,
          );
        }
      };

      if (!reduceMotion) {
        stopTypewriter(agentId);
        refs.printTimer = window.setInterval(() => {
          if (controller.signal.aborted) {
            stopTypewriter(agentId);
            return;
          }
          if (displayedLen < targetText.length) {
            const backlog = targetText.length - displayedLen;
            const step = backlog > 140 ? 6 : backlog > 50 ? 3 : 2;
            displayedLen = Math.min(targetText.length, displayedLen + step);
            const nextSlice = targetText.slice(0, displayedLen);
            updateSession(agentId, (s) => ({
              ...s,
              messages: s.messages.map((msg) =>
                msg.id === tempAssistantId
                  ? { ...msg, content: nextSlice }
                  : msg,
              ),
            }));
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
          conversationId: convIdAtStart,
          message: trimmed,
          signal: controller.signal,
          onMeta: (meta) => {
            updateSession(agentId, (s) => ({
              ...s,
              activeConversationId: meta.conversation_id,
            }));
          },
          onStatus: (status) => {
            updateSession(agentId, (s) => ({
              ...s,
              waitingFirstToken: true,
              statusMessage:
                status === "still working" ? "Still working..." : status,
            }));
          },
          onDelta: (chunk) => {
            targetText += chunk;
            refs.partialText = targetText;
            emitCompletedSentences(false);

            updateSession(agentId, (s) => ({
              ...s,
              waitingFirstToken: false,
              statusMessage: null,
              messages: reduceMotion
                ? s.messages.map((msg) =>
                    msg.id === tempAssistantId
                      ? { ...msg, content: targetText }
                      : msg,
                  )
                : s.messages,
            }));
            if (reduceMotion) {
              displayedLen = targetText.length;
            }
          },
          onPendingAction: (payload) => {
            stopTypewriter(agentId);
            refs.tempAssistantId = null;
            refs.partialText = "";
            const viewingNow = isCurrentlyViewed();

            updateSession(agentId, (s) => {
              const withoutCurrent = s.conversations.filter(
                (item) => item.id !== payload.conversation.id,
              );
              return {
                ...s,
                activeConversationId: payload.conversation.id,
                conversations: [payload.conversation, ...withoutCurrent],
                messages: s.messages.flatMap((msg) => {
                  if (msg.id === tempUserId) {
                    return [payload.user_message];
                  }
                  if (msg.id === tempAssistantId) {
                    return payload.assistant_message
                      ? [payload.assistant_message]
                      : [];
                  }
                  return [msg];
                }),
                pendingActions: [
                  ...s.pendingActions.filter(
                    (item) => item.id !== payload.action.id,
                  ),
                  payload.action,
                ],
                streamingBubbleId: null,
                isStreaming: false,
                waitingFirstToken: false,
                statusMessage: null,
                hasUnreadReply: !viewingNow,
              };
            });

            if (viewingNow) {
              voiceHooksMap.current[agentId]?.onPendingActionProposed?.();
            }
          },
          onDone: (payload) => {
            streamDonePayload = payload;
            targetText = payload.assistant_message.content;
            refs.partialText = targetText;
            emitCompletedSentences(true);
            // If user navigated away while response completed, finalize right away
            // without waiting on background 20ms typewriter ticks.
            if (
              reduceMotion ||
              displayedLen >= targetText.length ||
              !isCurrentlyViewed()
            ) {
              displayedLen = targetText.length;
              finalizePrintedMessage(payload);
            }
          },
        });

        if (controller.signal.aborted) {
          return false;
        }
        return true;
      } catch (err) {
        stopTypewriter(agentId);
        refs.tempAssistantId = null;
        refs.partialText = "";
        if (controller.signal.aborted) {
          return false;
        }
        if (handleAuthFailureIfCleared()) {
          return false;
        }
        const viewingNow = isCurrentlyViewed();
        updateSession(agentId, (s) => ({
          ...s,
          messages: s.messages.filter(
            (msg) => msg.id !== tempUserId && msg.id !== tempAssistantId,
          ),
          failedPrompt: trimmed,
          errorMessage:
            err instanceof Error
              ? err.message
              : "Something went wrong. Please retry.",
          streamingBubbleId: null,
          isStreaming: false,
          waitingFirstToken: false,
          statusMessage: null,
          hasUnreadReply: !viewingNow,
        }));
        return false;
      }
    },
    [
      handleAuthFailureIfCleared,
      logout,
      navigate,
      stopTypewriter,
      updateSession,
    ],
  );

  const confirmPendingAction = useCallback(
    async (
      agentId: string,
      actionId: number,
      editedArguments?: Record<string, unknown>,
    ) => {
      const current = sessionsRef.current[agentId];
      if (current?.resolvingActionId !== null && current?.resolvingActionId !== undefined) {
        return false;
      }
      if (current?.isStreaming) {
        return false;
      }
      const token = getToken();
      if (!token) {
        logout();
        navigate("/login", { replace: true });
        return false;
      }

      updateSession(agentId, (s) => {
        const nextErrs = { ...s.actionErrors };
        delete nextErrs[actionId];
        return { ...s, actionErrors: nextErrs, resolvingActionId: actionId };
      });

      try {
        const result = await confirmAction(token, actionId, editedArguments);
        const viewingNow = activeViewingAgentIdRef.current === agentId;
        updateSession(agentId, (s) => ({
          ...s,
          resolvingActionId: null,
          pendingActions: s.pendingActions.map((item) =>
            item.id === actionId ? result.action : item,
          ),
          messages: s.messages.some((m) => m.id === result.assistant_message.id)
            ? s.messages
            : [...s.messages, result.assistant_message],
          hasUnreadReply: !viewingNow,
        }));
        if (viewingNow) {
          voiceHooksMap.current[agentId]?.onAssistantReply?.(
            result.assistant_message.content,
          );
        }
        return true;
      } catch (err) {
        if (handleAuthFailureIfCleared()) {
          return false;
        }
        updateSession(agentId, (s) => ({
          ...s,
          resolvingActionId: null,
          actionErrors: {
            ...s.actionErrors,
            [actionId]:
              err instanceof Error ? err.message : "Could not confirm action.",
          },
        }));
        try {
          const latest = await fetchAction(token, actionId);
          updateSession(agentId, (s) => ({
            ...s,
            pendingActions: s.pendingActions.map((item) =>
              item.id === actionId ? latest : item,
            ),
          }));
        } catch {
          // Keep current action card state if refresh fails
        }
        return false;
      }
    },
    [handleAuthFailureIfCleared, logout, navigate, updateSession],
  );

  const cancelPendingAction = useCallback(
    async (agentId: string, actionId: number) => {
      const current = sessionsRef.current[agentId];
      if (current?.resolvingActionId !== null && current?.resolvingActionId !== undefined) {
        return false;
      }
      if (current?.isStreaming) {
        return false;
      }
      const token = getToken();
      if (!token) {
        logout();
        navigate("/login", { replace: true });
        return false;
      }

      updateSession(agentId, (s) => {
        const nextErrs = { ...s.actionErrors };
        delete nextErrs[actionId];
        return { ...s, actionErrors: nextErrs, resolvingActionId: actionId };
      });

      try {
        const result = await cancelAction(token, actionId);
        const viewingNow = activeViewingAgentIdRef.current === agentId;
        updateSession(agentId, (s) => ({
          ...s,
          resolvingActionId: null,
          pendingActions: s.pendingActions.map((item) =>
            item.id === actionId ? result.action : item,
          ),
          messages: s.messages.some((m) => m.id === result.assistant_message.id)
            ? s.messages
            : [...s.messages, result.assistant_message],
          hasUnreadReply: !viewingNow,
        }));
        if (viewingNow) {
          voiceHooksMap.current[agentId]?.onAssistantReply?.(
            result.assistant_message.content,
          );
        }
        return true;
      } catch (err) {
        if (handleAuthFailureIfCleared()) {
          return false;
        }
        updateSession(agentId, (s) => ({
          ...s,
          resolvingActionId: null,
          actionErrors: {
            ...s.actionErrors,
            [actionId]:
              err instanceof Error ? err.message : "Could not cancel action.",
          },
        }));
        try {
          const latest = await fetchAction(token, actionId);
          updateSession(agentId, (s) => ({
            ...s,
            pendingActions: s.pendingActions.map((item) =>
              item.id === actionId ? latest : item,
            ),
          }));
        } catch {
          // Keep current action card state if refresh fails
        }
        return false;
      }
    },
    [handleAuthFailureIfCleared, logout, navigate, updateSession],
  );

  const getSession = useCallback(
    (agentId: string) => sessions[agentId] ?? createInitialSession(),
    [sessions],
  );

  const markAgentRead = useCallback(
    (agentId: string) => {
      updateSession(agentId, (s) =>
        s.hasUnreadReply ? { ...s, hasUnreadReply: false } : s,
      );
    },
    [updateSession],
  );

  const appendLocalTurn = useCallback(
    (agentId: string, userText: string, assistantText: string) => {
      const now = new Date().toISOString();
      const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const userMsg: ChatMessage = {
        id: `local-user-${stamp}`,
        role: "user",
        content: userText,
        created_at: now,
      };
      const assistantMsg: ChatMessage = {
        id: `local-assistant-${stamp}`,
        role: "assistant",
        content: assistantText,
        created_at: now,
      };
      updateSession(agentId, (s) => ({
        ...s,
        messages: [...s.messages, userMsg, assistantMsg],
        errorMessage: null,
        failedPrompt: null,
        hasUnreadReply: activeViewingAgentIdRef.current !== agentId,
      }));
      voiceHooksMap.current[agentId]?.onAssistantReply?.(assistantText);
    },
    [updateSession],
  );

  return (
    <AgentChatContext.Provider
      value={{
        sessions,
        activeViewingAgentId,
        getSession,
        ensureHistoryLoaded,
        registerVoiceHooks,
        selectConversation,
        startNewChat,
        removeConversation,
        sendMessage,
        appendLocalTurn,
        stopStreaming,
        confirmPendingAction,
        cancelPendingAction,
        markAgentRead,
      }}
    >
      {children}
    </AgentChatContext.Provider>
  );
}

export function useAgentChatContext(): AgentChatContextValue {
  const ctx = useContext(AgentChatContext);
  if (!ctx) {
    throw new Error("useAgentChatContext must be used inside AgentChatProvider");
  }
  return ctx;
}
