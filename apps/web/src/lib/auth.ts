/** Authentication API client, token storage, and form validation helpers. */

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: AuthUser;
}

export interface HealthResponse {
  status: string;
  message: string;
}

export interface AgentVoiceConfig {
  rate?: number;
  pitch?: number;
  preferredVoice?: string | null;
  micVariant?: string | null;
}

export interface AgentSummary {
  id: string;
  name: string;
  tagline: string;
  accent: string;
  gradient: [string, string];
  orb: string;
  languages: string[];
  audienceTag?: string | null;
  greeting: string;
  suggestions: string[];
  voice?: AgentVoiceConfig | null;
}

export const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? "http://localhost:8000";
const TOKEN_STORAGE_KEY = "woicely_access_token";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Read the JWT access token from sessionStorage (cleared when the browser closes). */
export function getToken(): string | null {
  try {
    return window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Persist the JWT access token in sessionStorage. */
export function setToken(token: string): void {
  window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
}

/** Remove the stored JWT access token. */
export function clearToken(): void {
  try {
    window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors when unavailable.
  }
}

export function validateName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) {
    return "Please enter your name.";
  }
  if (trimmed.length > 120) {
    return "Name must be 120 characters or fewer.";
  }
  return null;
}

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) {
    return "Please enter your email address.";
  }
  if (!EMAIL_PATTERN.test(trimmed)) {
    return "Please enter a valid email address.";
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (!password) {
    return "Please enter a password.";
  }
  if (password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  if (new TextEncoder().encode(password).length > 72) {
    return "Password must be 72 bytes or fewer.";
  }
  return null;
}

interface ValidationDetailItem {
  msg?: string;
}

interface ErrorPayload {
  detail?: string | ValidationDetailItem[];
}

export function extractErrorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") {
    return fallback;
  }
  const detail = (payload as ErrorPayload).detail;
  if (typeof detail === "string" && detail.trim()) {
    return detail;
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const firstMsg = detail[0]?.msg;
    if (typeof firstMsg === "string" && firstMsg.trim()) {
      return firstMsg.replace(/^Value error,\s*/i, "");
    }
  }
  return fallback;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, init);
  } catch {
    throw new Error("Could not reach the API server. Make sure it is running.");
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Response may not contain JSON.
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

export async function registerUser(input: {
  name: string;
  email: string;
  password: string;
}): Promise<TokenResponse> {
  return requestJson<TokenResponse>("/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: input.name.trim(),
      email: input.email.trim().toLowerCase(),
      password: input.password,
    }),
  });
}

export async function loginUser(input: {
  email: string;
  password: string;
}): Promise<TokenResponse> {
  return requestJson<TokenResponse>("/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: input.email.trim().toLowerCase(),
      password: input.password,
    }),
  });
}

export async function fetchCurrentUser(token: string): Promise<AuthUser> {
  return requestJson<AuthUser>("/me", {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return requestJson<HealthResponse>("/health", { signal });
}

export async function fetchAgents(
  token: string,
  signal?: AbortSignal,
): Promise<AgentSummary[]> {
  return requestJson<AgentSummary[]>("/agents", {
    signal,
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}
