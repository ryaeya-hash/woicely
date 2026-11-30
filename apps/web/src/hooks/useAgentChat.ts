import { useCallback, useEffect, useRef } from "react";
import { useAgentChatContext } from "../context/AgentChatContext";

interface UseAgentChatOptions {
  agentId: string;
  /** When true, automatically loads the most recent conversation on mount/agent change. */
  autoLoadLatest?: boolean;
  onAssistantReply?: (text: string) => void;
  onAssistantSentence?: (sentence: string, isFirstChunk: boolean) => void;
  onPendingActionProposed?: () => void;
}

/**
 * Per-agent chat interface backed by the workspace-level AgentChatContext so
 * streams keep running in the background across agent/tab switches.
 */
export function useAgentChat({
  agentId,
  autoLoadLatest = true,
  onAssistantReply,
  onAssistantSentence,
  onPendingActionProposed,
}: UseAgentChatOptions) {
  const ctx = useAgentChatContext();
  const session = ctx.getSession(agentId);

  const onAssistantReplyRef = useRef(onAssistantReply);
  const onAssistantSentenceRef = useRef(onAssistantSentence);
  const onPendingActionProposedRef = useRef(onPendingActionProposed);
  onAssistantReplyRef.current = onAssistantReply;
  onAssistantSentenceRef.current = onAssistantSentence;
  onPendingActionProposedRef.current = onPendingActionProposed;

  useEffect(() => {
    ctx.ensureHistoryLoaded(agentId, autoLoadLatest);
  }, [agentId, autoLoadLatest, ctx]);

  useEffect(() => {
    return ctx.registerVoiceHooks(agentId, {
      onAssistantReply: (text) => onAssistantReplyRef.current?.(text),
      onAssistantSentence: (sentence, isFirst) =>
        onAssistantSentenceRef.current?.(sentence, isFirst),
      onPendingActionProposed: () => onPendingActionProposedRef.current?.(),
    });
  }, [agentId, ctx]);

  const selectConversation = useCallback(
    (conversationId: number) => ctx.selectConversation(agentId, conversationId),
    [agentId, ctx],
  );
  const startNewChat = useCallback(
    () => ctx.startNewChat(agentId),
    [agentId, ctx],
  );
  const removeConversation = useCallback(
    (conversationId: number) => ctx.removeConversation(agentId, conversationId),
    [agentId, ctx],
  );
  const sendMessage = useCallback(
    (rawText: string) => ctx.sendMessage(agentId, rawText),
    [agentId, ctx],
  );
  const appendLocalTurn = useCallback(
    (userText: string, assistantText: string) =>
      ctx.appendLocalTurn(agentId, userText, assistantText),
    [agentId, ctx],
  );
  const stopStreaming = useCallback(
    () => ctx.stopStreaming(agentId),
    [agentId, ctx],
  );
  const confirmPendingAction = useCallback(
    (actionId: number, editedArguments?: Record<string, unknown>) =>
      ctx.confirmPendingAction(agentId, actionId, editedArguments),
    [agentId, ctx],
  );
  const cancelPendingAction = useCallback(
    (actionId: number) => ctx.cancelPendingAction(agentId, actionId),
    [agentId, ctx],
  );

  return {
    conversations: session.conversations,
    historyLoading: session.historyLoading,
    activeConversationId: session.activeConversationId,
    messages: session.messages,
    pendingActions: session.pendingActions,
    resolvingActionId: session.resolvingActionId,
    actionErrors: session.actionErrors,
    loadingMessages: session.loadingMessages,
    isStreaming: session.isStreaming,
    waitingFirstToken: session.waitingFirstToken,
    statusMessage: session.statusMessage,
    streamingBubbleId: session.streamingBubbleId,
    errorMessage: session.errorMessage,
    failedPrompt: session.failedPrompt,
    hasUnreadReply: session.hasUnreadReply,
    selectConversation,
    startNewChat,
    removeConversation,
    sendMessage,
    appendLocalTurn,
    stopStreaming,
    confirmPendingAction,
    cancelPendingAction,
  };
}
