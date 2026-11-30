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
      className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)]/95 p-5 shadow-sm backdrop-blur-md"
    >
      {/* Language Pair Selector Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-1 flex-wrap items-end gap-2.5">
          <div className="min-w-[140px] flex-1">
            <label
              htmlFor="fluencia-source-lang"
              className="mb-1 block text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]"
            >
              Speak in (From)
            </label>
            <select
              id="fluencia-source-lang"
              value={sourceLang}
              onChange={(e) => onChangeSourceLang(e.target.value as VoiceLangCode)}
              className="min-h-11 w-full cursor-pointer rounded-2xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-sm font-semibold text-[var(--text)] focus:border-[var(--accent)] focus:outline-none sm:text-base"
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
            className="min-h-11 cursor-pointer rounded-2xl border border-[var(--border)] bg-[var(--bg)] px-4 py-2 text-sm font-bold text-[var(--text)] transition hover:border-[var(--accent)]"
          >
            ⇄ Swap
          </button>

          <div className="min-w-[140px] flex-1">
            <label
              htmlFor="fluencia-target-lang"
              className="mb-1 block text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]"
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
              className="min-h-11 w-full cursor-pointer rounded-2xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-sm font-semibold text-[var(--text)] focus:border-[var(--accent)] focus:outline-none sm:text-base"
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
              className="mb-1 block text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]"
            >
              Or any other language
            </label>
            <input
              id="fluencia-any-lang"
              type="text"
              value={customTargetName}
              onChange={(e) => onChangeCustomTargetName(e.target.value)}
              placeholder="e.g. Spanish, Tamil, French"
              className="min-h-11 w-full rounded-2xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none sm:text-base"
            />
          </div>
        </div>
      </div>

      {/* Live Visible Transcript + Latest Translated Output */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg)]/80 p-4">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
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
          <p className="min-h-[44px] text-base font-medium text-[var(--text)] sm:text-lg">
            {liveText.trim()
              ? liveText
              : cleanDisplayUserText
                ? cleanDisplayUserText
                : "Your spoken or typed text will appear right here..."}
          </p>
        </div>

        <div
          className="rounded-2xl border p-4"
          style={{
            borderColor: "color-mix(in srgb, var(--accent) 45%, var(--border))",
            backgroundColor: "color-mix(in srgb, var(--accent) 10%, var(--bg))",
          }}
        >
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wide text-[var(--text)]">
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
                  className="cursor-pointer rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text)]"
                >
                  {copiedId === String(lastAssistantMsg.id) ? "Copied" : "Copy"}
                </button>
              </div>
            )}
          </div>
          {isStreaming ? (
            <p className="min-h-[44px] text-base font-semibold text-[var(--text)] sm:text-lg">
              Translating...
            </p>
          ) : parsedTranslation ? (
            <div className="min-h-[44px] space-y-1">
              <p className="text-lg font-bold text-[var(--text)] sm:text-xl">
                {parsedTranslation.translation}
              </p>
              {parsedTranslation.pronunciation && (
                <p className="text-xs font-medium text-[var(--text-muted)] sm:text-sm">
                  English:{" "}
                  <span className="font-semibold text-[var(--text)]">
                    {parsedTranslation.pronunciation}
                  </span>
                </p>
              )}
            </div>
          ) : (
            <p className="min-h-[44px] text-base font-semibold text-[var(--text)] sm:text-lg">
              Your translation will appear right here.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
