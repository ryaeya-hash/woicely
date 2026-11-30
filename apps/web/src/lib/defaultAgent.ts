/** Persists an optional default startup assistant (for example NESTA for elders). */

const DEFAULT_AGENT_STORAGE_KEY = "woicely.defaultAgentId";

export function getDefaultAgentId(): string | null {
  try {
    if (typeof window === "undefined") {
      return null;
    }
    const raw = window.localStorage.getItem(DEFAULT_AGENT_STORAGE_KEY)?.trim();
    return raw || null;
  } catch {
    return null;
  }
}

export function setDefaultAgentId(agentId: string | null): void {
  try {
    if (typeof window === "undefined") {
      return;
    }
    if (!agentId) {
      window.localStorage.removeItem(DEFAULT_AGENT_STORAGE_KEY);
    } else {
      window.localStorage.setItem(DEFAULT_AGENT_STORAGE_KEY, agentId);
    }
  } catch {
    // Ignore storage errors when unavailable.
  }
}
