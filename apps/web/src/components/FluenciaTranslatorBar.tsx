import { useState } from "react";
import type { ChatMessage } from "../lib/chat";
import { parseTranslatorOutput, type VoiceLangCode } from "../voice";

export type FluenciaLangOption = {
  code: VoiceLangCode | "auto";
  label: string;
  nativeLabel: string;
};

export const FLUENCIA_LANGUAGES: readonly FluenciaLangOption[] = [
  { code: "en", label: "English", nativeLabel: "English" },
  { code: "kn", label: "Kannada", nativeLabel: "ಕನ್ನಡ" },
  { code: "hi", label: "Hindi", nativeLabel: "हिन्दी" },
  { code: "mr", label: "Marathi", nativeLabel: "मराठी" },
] as const;

interface FluenciaTranslatorBarProps {
  sourceLang: VoiceLangCode;
  targetLang: VoiceLangCode;
  customTargetName: string;
  liveText: string;
  isListening: boolean;
  isStreaming: boolean;
  messages: ChatMessage[];
  onChangeSourceLang: (lang: VoiceLangCode) => void;
  onChangeTargetLang: (lang: VoiceLangCode) => void;
  onChangeCustomTargetName: (value: string) => void;
  onSwapLanguages: () => void;
  onSpeakText: (text: string, lang: string) => void;
}

function getLangDisplayName(code: VoiceLangCode, customName?: string): string {
  if (customName && customName.trim()) {
    return customName.trim();
  }
  const found = FLUENCIA_LANGUAGES.find((opt) => opt.code === code);
  return found ? found.label : "English";
}

/**
 * Visible live voice translator bar for Fluencia:
 * - Quick From -> To switcher (English, Kannada, Hindi, Marathi + any custom language)
 * - Live visible spoken transcript box while speaking or idle
 * - Latest visible translation display with "Speak" and "Copy" actions
 */
export function FluenciaTranslatorBar({
  sourceLang,
  targetLang,
  customTargetName,
  liveText,
  isListening,
  isStreaming,
  messages,
  onChangeSourceLang,
  onChangeTargetLang,
  onChangeCustomTargetName,
  onSwapLanguages,
  onSpeakText,
}: FluenciaTranslatorBarProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const lastAssistantMsg = [...messages]
    .reverse()
    .find((m) => m.role === "assistant" && m.content.trim().length > 0);
  const lastUserMsg = [...messages]
    .reverse()
    .find((m) => m.role === "user" && m.content.trim().length > 0);

  const cleanDisplayUserText = lastUserMsg
    ? lastUserMsg.content.replace(/^Translate\s+(?:from\s+[^:]+?\s+to\s+[^:]+?|to\s+[^:]+?):\s*/i, "")
    : "";

  const targetDisplayName = getLangDisplayName(targetLang, customTargetName);
  const parsedTranslation = lastAssistantMsg
    ? parseTranslatorOutput(lastAssistantMsg.content)
    : null;

  async function handleCopyTranslation(text: string, msgId: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(msgId);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failures.
    }
  }

  return (
    <div
      data-kit="fluencia-translator-bar"
      className="fl-translator-bar space-y-4 rounded-3xl border p-5 shadow-sm"
    >
      {/* Language Pair Selector Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-1 flex-wrap items-end gap-2.5">
          <div className="min-w-[140px] flex-1">
            <label
              htmlFor="fluencia-source-lang"
              className="fl-translator-label mb-1 block text-xs font-bold uppercase tracking-wide"
            >
              Speak in (From)
            </label>
            <select
              id="fluencia-source-lang"
              value={sourceLang}
              onChange={(e) => onChangeSourceLang(e.target.value as VoiceLangCode)}
              className="fl-translator-control min-h-11 w-full cursor-pointer rounded-2xl border px-3.5 py-2 text-sm font-semibold focus:border-[var(--accent)] focus:outline-none sm:text-base"
            >
              {FLUENCIA_LANGUAGES.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label} ({opt.nativeLabel})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={onSwapLanguages}
            title="Swap source and target language"
            aria-label="Swap languages"
            className="fl-translator-control inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-2xl border px-4 py-2 text-sm font-bold transition hover:border-[var(--accent)]"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4"
            >
              <path d="m17 2 4 4-4 4" />
              <path d="M3 6h18" />
              <path d="m7 22-4-4 4-4" />
              <path d="M21 18H3" />
            </svg>
            <span>Swap</span>
          </button>

          <div className="min-w-[140px] flex-1">
            <label
              htmlFor="fluencia-target-lang"
              className="fl-translator-label mb-1 block text-xs font-bold uppercase tracking-wide"
            >
              Translate To
            </label>
            <select
              id="fluencia-target-lang"
              value={targetLang}
              onChange={(e) => {
                onChangeCustomTargetName("");
                onChangeTargetLang(e.target.value as VoiceLangCode);
              }}
              className="fl-translator-control min-h-11 w-full cursor-pointer rounded-2xl border px-3.5 py-2 text-sm font-semibold focus:border-[var(--accent)] focus:outline-none sm:text-base"
            >
              {FLUENCIA_LANGUAGES.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label} ({opt.nativeLabel})
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-[150px] flex-1">
            <label
              htmlFor="fluencia-any-lang"
              className="fl-translator-label mb-1 block text-xs font-bold uppercase tracking-wide"
            >
              Or any other language
            </label>
            <input
              id="fluencia-any-lang"
              type="text"
              value={customTargetName}
              onChange={(e) => onChangeCustomTargetName(e.target.value)}
              placeholder="e.g. Spanish, Tamil, French"
              className="fl-translator-control min-h-11 w-full rounded-2xl border px-3.5 py-2 text-sm focus:border-[var(--accent)] focus:outline-none sm:text-base"
            />
          </div>
        </div>
      </div>

      {/* Live Visible Transcript + Latest Translated Output */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="fl-spoken-box rounded-2xl border p-4">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="fl-translator-label text-xs font-bold uppercase tracking-wide">
              Visible Spoken Text ({getLangDisplayName(sourceLang)})
            </span>
            {isListening && (
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-bold text-white"
                style={{ backgroundColor: "var(--accent)" }}
              >
                Listening...
              </span>
            )}
          </div>
          <p className="fl-translator-value min-h-[44px] text-base font-medium sm:text-lg">
            {liveText.trim()
              ? liveText
              : cleanDisplayUserText
                ? cleanDisplayUserText
                : "Your spoken or typed text will appear right here..."}
          </p>
        </div>

        <div className="fl-translation-box rounded-2xl border p-4">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="fl-translator-value text-xs font-bold uppercase tracking-wide">
              Translation ({targetDisplayName})
            </span>
            {lastAssistantMsg && parsedTranslation && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onSpeakText(
                      parsedTranslation.translation,
                      customTargetName.trim() ? "en" : targetLang,
                    )
                  }
                  className="cursor-pointer rounded-full px-2.5 py-1 text-xs font-bold text-white"
                  style={{ backgroundColor: "var(--accent)" }}
                >
                  Speak
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyTranslation(
                      parsedTranslation.translation,
                      String(lastAssistantMsg.id),
                    )
                  }
                  className="fl-translator-control cursor-pointer rounded-full border px-2.5 py-1 text-xs font-semibold"
                >
                  {copiedId === String(lastAssistantMsg.id) ? "Copied" : "Copy"}
                </button>
              </div>
            )}
          </div>
          {isStreaming ? (
            <p className="fl-translator-value min-h-[44px] text-base font-semibold sm:text-lg">
              Translating...
            </p>
          ) : parsedTranslation ? (
            <div className="min-h-[44px] space-y-1">
              <p className="fl-translator-value text-lg font-bold sm:text-xl">
                {parsedTranslation.translation}
              </p>
              {parsedTranslation.pronunciation && (
                <p className="fl-translator-label text-xs font-medium sm:text-sm">
                  English:{" "}
                  <span className="fl-translator-value font-semibold">
                    {parsedTranslation.pronunciation}
                  </span>
                </p>
              )}
            </div>
          ) : (
            <p className="fl-translator-value min-h-[44px] text-base font-semibold sm:text-lg">
              Your translation will appear right here.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
