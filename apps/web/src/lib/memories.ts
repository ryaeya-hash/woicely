/** API client for per-user persistent AI agent memories. */

import { API_BASE_URL, clearToken, extractErrorMessage } from "./auth";

export interface AgentMemoryItem {
  id: number;
  agent_id: string;
  fact: string;
  created_at: string;
}

async function memoryFetch<T>(
  path: string,
  token: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });
  if (response.status === 204) {
    return undefined as T;
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Non-JSON response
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

export async function fetchMemories(
  token: string,
  agentId: string,
): Promise<AgentMemoryItem[]> {
  return memoryFetch<AgentMemoryItem[]>(
    `/memories?agent_id=${encodeURIComponent(agentId)}`,
    token,
  );
}

export async function createMemory(
  token: string,
  agentId: string,
  fact: string,
): Promise<AgentMemoryItem> {
  return memoryFetch<AgentMemoryItem>("/memories", token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ agent_id: agentId, fact }),
  });
}

export async function deleteMemory(
  token: string,
  memoryId: number,
): Promise<void> {
  return memoryFetch<void>(`/memories/${memoryId}`, token, {
    method: "DELETE",
  });
}
