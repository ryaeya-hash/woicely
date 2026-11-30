/** Chat SSE streaming and conversation history API client. */

import { API_BASE_URL, clearToken, extractErrorMessage } from "./auth";

export interface ChatMessage {
  id: number | string;
  conversation_id?: number;
  role: "user" | "assistant";
  content: string;
  created_at?: string;
}

export interface ConversationSummary {
  id: number;
  agent_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface ActionFieldSchema {
  name: string;
  label: string;
  type: "string" | "number" | "integer" | "boolean";
  required: boolean;
  description: string | null;
}

export type PendingActionStatus =
  | "pending"
  | "confirmed"
  | "cancelled"
  | "expired"
  | "failed";

export interface PendingAction {
  id: number;
  agent_id: string;
  conversation_id: number;
  tool_name: string;
  title: string;
  arguments: Record<string, unknown>;
  fields: ActionFieldSchema[];
  status: PendingActionStatus;
  result: Record<string, unknown> | null;
  created_at: string;
  expires_at: string;
}

export interface ConversationDetail extends ConversationSummary {
  messages: ChatMessage[];
  pending_actions?: PendingAction[];
}

export interface ChatDonePayload {
  conversation: ConversationSummary;
  user_message: ChatMessage;
  assistant_message: ChatMessage;
}

export interface ChatPendingActionPayload {
  conversation: ConversationSummary;
  user_message: ChatMessage;
  assistant_message: ChatMessage | null;
  action: PendingAction;
}

export interface ActionResolutionResponse {
  action: PendingAction;
  assistant_message: ChatMessage;
}

async function authFetchJson<T>(
  path: string,
  token: string,
  init?: RequestInit,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new Error("Could not reach the API server. Make sure it is running.");
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Non-JSON body
  }

  if (!response.ok) {
    if (response.status === 401) {
      clearToken();
    }
    throw new Error(
      extractErrorMessage(body, `Request failed (${response.status}).`),
    );
  }

  return body as T;
}

export async function fetchConversations(
  token: string,
  agentId: string,
  signal?: AbortSignal,
): Promise<ConversationSummary[]> {
  const query = encodeURIComponent(agentId);
  return authFetchJson<ConversationSummary[]>(
    `/conversations?agent_id=${query}`,
    token,
    { signal },
  );
}

export async function fetchConversationDetail(
  token: string,
  conversationId: number,
  signal?: AbortSignal,
): Promise<ConversationDetail> {
  return authFetchJson<ConversationDetail>(
    `/conversations/${conversationId}`,
    token,
    { signal },
  );
}

export async function deleteConversation(
  token: string,
  conversationId: number,
): Promise<void> {
  return authFetchJson<void>(`/conversations/${conversationId}`, token, {
    method: "DELETE",
  });
}

export async function fetchAction(
  token: string,
  actionId: number,
): Promise<PendingAction> {
  return authFetchJson<PendingAction>(`/actions/${actionId}`, token);
}

export async function confirmAction(
  token: string,
  actionId: number,
  editedArguments?: Record<string, unknown>,
): Promise<ActionResolutionResponse> {
  return authFetchJson<ActionResolutionResponse>(
    `/actions/${actionId}/confirm`,
    token,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        editedArguments ? { arguments: editedArguments } : {},
      ),
    },
  );
}

export async function cancelAction(
  token: string,
  actionId: number,
): Promise<ActionResolutionResponse> {
  return authFetchJson<ActionResolutionResponse>(
    `/actions/${actionId}/cancel`,
    token,
    { method: "POST" },
  );
}

export async function streamChatMessage(params: {
  token: string;
  agentId: string;
  conversationId: number | null;
  message: string;
  signal?: AbortSignal;
  onMeta?: (meta: { conversation_id: number; title: string }) => void;
  onStatus?: (status: string) => void;
  onDelta: (text: string) => void;
  onPendingAction?: (payload: ChatPendingActionPayload) => void;
  onDone: (payload: ChatDonePayload) => void;
}): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/chat`, {
      method: "POST",
      signal: params.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.token}`,
      },
      body: JSON.stringify({
        agent_id: params.agentId,
        conversation_id: params.conversationId,
        message: params.message,
      }),
    });
  } catch (err) {
    if (params.signal?.aborted) {
      return;
    }
    throw new Error(
      err instanceof Error && err.name === "AbortError"
        ? "Request cancelled."
        : "Could not reach the API server. Make sure it is running.",
    );
  }

  if (!response.ok) {
    if (response.status === 401) {
      clearToken();
    }
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      // Non-JSON error body
    }
    throw new Error(
      extractErrorMessage(body, `Unable to send message (${response.status}).`),
    );
  }

  if (!response.body) {
    throw new Error("Streaming is not supported by this browser.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let completed = false;

  const processEventBlock = (rawBlock: string) => {
    const lines = rawBlock.split("\n");
    let eventName = "message";
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    if (dataLines.length === 0) {
      return;
    }
    const rawData = dataLines.join("\n");
    const parsed = JSON.parse(rawData) as Record<string, unknown>;

    if (eventName === "meta" && params.onMeta) {
      params.onMeta({
        conversation_id: Number(parsed.conversation_id),
        title: String(parsed.title ?? ""),
      });
    } else if (eventName === "status" && params.onStatus) {
      params.onStatus(String(parsed.status ?? "still working"));
    } else if (eventName === "delta") {
      params.onDelta(String(parsed.text ?? ""));
    } else if (eventName === "error") {
      throw new Error(
        typeof parsed.detail === "string"
          ? parsed.detail
          : "Unable to generate a response.",
      );
    } else if (eventName === "pending_action") {
      completed = true;
      if (params.onPendingAction) {
        params.onPendingAction(parsed as unknown as ChatPendingActionPayload);
      }
    } else if (eventName === "done") {
      completed = true;
      params.onDone(parsed as unknown as ChatDonePayload);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");

    let separatorIndex = buffer.indexOf("\n\n");
    while (separatorIndex !== -1) {
      const block = buffer.slice(0, separatorIndex).trim();
      buffer = buffer.slice(separatorIndex + 2);
      if (block) {
        processEventBlock(block);
      }
      separatorIndex = buffer.indexOf("\n\n");
    }
  }

  if (buffer.trim()) {
    processEventBlock(buffer.trim());
  }

  if (!completed && !params.signal?.aborted) {
    throw new Error("Stream ended unexpectedly. Please try again.");
  }
}
