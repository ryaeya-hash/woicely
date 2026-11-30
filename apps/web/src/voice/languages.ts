/** Supported voice language choices mapped to BCP-47 locale codes and storage. */

export type VoiceLangCode = "en" | "hinglish" | "hi" | "mr" | "kn";

export interface VoiceLanguageOption {
  code: VoiceLangCode;
  label: string;
  locale: "en-IN" | "hi-IN" | "mr-IN" | "kn-IN";
}

export const VOICE_LANGUAGE_OPTIONS: readonly VoiceLanguageOption[] = [
  { code: "en", label: "English", locale: "en-IN" },
  { code: "hinglish", label: "Hinglish", locale: "en-IN" },
  { code: "hi", label: "Hindi", locale: "hi-IN" },
  { code: "mr", label: "Marathi", locale: "mr-IN" },
  { code: "kn", label: "Kannada", locale: "kn-IN" },
] as const;

const VOICE_LANG_STORAGE_PREFIX = "woicly.voice.lang.";
const VOICE_MUTE_STORAGE_KEY = "woicly.voice.muted";
const VOICE_AUTO_LISTEN_STORAGE_KEY = "woicly.voice.autoListen";
const VOICE_RATE_STORAGE_KEY = "woicly.voice.rate";

export const VOICE_SPEED_OPTIONS = [1.0, 1.16, 1.3] as const;
export type VoiceSpeed = (typeof VOICE_SPEED_OPTIONS)[number];

export function normalizeVoiceLangCode(raw?: string | null): VoiceLangCode {
  const lower = (raw ?? "").trim().toLowerCase();
  if (lower === "hi" || lower === "hi-in" || lower === "hindi") {
    return "hi";
  }
  if (lower === "mr" || lower === "mr-in" || lower === "marathi") {
    return "mr";
  }
  if (lower === "kn" || lower === "kn-in" || lower === "kannada") {
    return "kn";
  }
  if (lower === "hinglish") {
    return "hinglish";
  }
  return "en";
}

export function resolveVoiceLocale(
  langOrLocale: string,
): "en-IN" | "hi-IN" | "mr-IN" | "kn-IN" {
  const normalized = normalizeVoiceLangCode(langOrLocale);
  const found = VOICE_LANGUAGE_OPTIONS.find((opt) => opt.code === normalized);
  return found ? found.locale : "en-IN";
}

export function getVoiceLanguageLabel(langOrLocale: string): string {
  const lower = langOrLocale.trim().toLowerCase();
  const exact = VOICE_LANGUAGE_OPTIONS.find((opt) => opt.code === lower);
  if (exact) {
    return exact.label;
  }
  const byLocale = VOICE_LANGUAGE_OPTIONS.find(
    (opt) => opt.locale.toLowerCase() === lower,
  );
  return byLocale ? byLocale.label : langOrLocale;
}

export function getDefaultVoiceLang(manifestLanguages?: string[]): VoiceLangCode {
  const first = manifestLanguages?.[0];
  return normalizeVoiceLangCode(first);
}

export function loadSavedVoiceLang(
  agentId: string,
  manifestLanguages?: string[],
): VoiceLangCode {
  try {
    const saved = window.localStorage.getItem(`${VOICE_LANG_STORAGE_PREFIX}${agentId}`);
    if (saved) {
      return normalizeVoiceLangCode(saved);
    }
  } catch {
    // Ignore storage errors (private mode / SSR / test)
  }
  return getDefaultVoiceLang(manifestLanguages);
}

export function saveVoiceLang(agentId: string, lang: VoiceLangCode): void {
  try {
    window.localStorage.setItem(`${VOICE_LANG_STORAGE_PREFIX}${agentId}`, lang);
  } catch {
    // Ignore storage errors
  }
}

export function loadVoiceMuted(): boolean {
  try {
    return window.localStorage.getItem(VOICE_MUTE_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function saveVoiceMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(VOICE_MUTE_STORAGE_KEY, muted ? "true" : "false");
  } catch {
    // Ignore storage errors
  }
}

export function loadAutoListen(): boolean {
  try {
    const raw = window.localStorage.getItem(VOICE_AUTO_LISTEN_STORAGE_KEY);
    return raw === null ? true : raw === "true";
  } catch {
    return true;
  }
}

export function saveAutoListen(enabled: boolean): void {
  try {
    window.localStorage.setItem(
      VOICE_AUTO_LISTEN_STORAGE_KEY,
      enabled ? "true" : "false",
    );
  } catch {
    // Ignore storage errors
  }
}

export function loadVoiceRate(): VoiceSpeed {
  try {
    const raw = window.localStorage.getItem(VOICE_RATE_STORAGE_KEY);
    const parsed = raw ? Number.parseFloat(raw) : NaN;
    if (parsed === 1 || parsed === 1.16 || parsed === 1.3) {
      return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return 1.16;
}

export function saveVoiceRate(rate: VoiceSpeed): void {
  try {
    window.localStorage.setItem(VOICE_RATE_STORAGE_KEY, String(rate));
  } catch {
    // Ignore storage errors
  }
}
