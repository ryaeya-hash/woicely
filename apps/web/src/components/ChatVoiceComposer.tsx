import { useState, type FormEvent, type KeyboardEvent } from "react";
import {
  VOICE_LANGUAGE_OPTIONS,
  VOICE_SPEED_OPTIONS,
  type VoiceError,
  type VoiceLangCode,
  type VoiceSpeed,
} from "../voice";

interface ChatVoiceComposerProps {
  inputText: string;
  onInputChange: (next: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  placeholder: string;
  isStreaming: boolean;
  onStopStreaming: () => void;
  voiceSupported: boolean;
  isSecureOrigin: boolean;
  isListening: boolean;
  isSpeaking: boolean;
  voiceLevel?: number;
  noSoundHeard?: boolean;
  isMuted: boolean;
  autoListen: boolean;
  voiceRate: VoiceSpeed;
  voiceLang: VoiceLangCode;
  voiceError: VoiceError | null;
  noVoiceHint: string | null;
  onToggleListening: () => void;
  onRetryListening: () => void;
  onDismissVoiceError: () => void;
  onDismissNoVoiceHint: () => void;
  onSelectVoiceLang: (lang: VoiceLangCode) => void;
  onToggleMute: () => void;
  onToggleAutoListen: () => void;
  onSelectVoiceRate: (rate: VoiceSpeed) => void;
  onInterruptSpeech: () => void;
  /** CSS gradient background applied to the Send and Mic buttons (themed via agent variables). */
  accentGradient?: string;
}

/**
 * Clean, voice-first chat dock featuring a morphing microphone control,
 * quiet-mic detection notice ("Sound is not being heard"), ChatGPT-style
 * Stop/Copy/Paste controls, and a sleek pill toolbar.
 */
export function ChatVoiceComposer({
  inputText,
  onInputChange,
  onSubmit,
  placeholder,
  isStreaming,
  onStopStreaming,
  voiceSupported,
  isSecureOrigin,
  isListening,
  isSpeaking,
  voiceLevel = 0,
  noSoundHeard = false,
  isMuted,
  autoListen,
  voiceRate,
  voiceLang,
  voiceError,
  noVoiceHint,
  onToggleListening,
  onRetryListening,
  onDismissVoiceError,
  onDismissNoVoiceHint,
  onSelectVoiceLang,
  onToggleMute,
  onToggleAutoListen,
  onSelectVoiceRate,
  onInterruptSpeech,
  accentGradient = "linear-gradient(135deg, var(--accent), var(--accent-2))",
}: ChatVoiceComposerProps) {
  const [typingOpen, setTypingOpen] = useState(false);

  const showTextBar = !voiceSupported || typingOpen;

  async function handlePasteFromClipboard() {
    if (isSpeaking) {
      onInterruptSpeech();
    }
    try {
      if (navigator.clipboard?.readText) {
        const clip = await navigator.clipboard.readText();
        if (clip) {
          onInputChange(inputText ? `${inputText}\n${clip}` : clip);
        }
      }
    } catch {
      // Clipboard read permission denied; Ctrl+V paste still works directly.
    }
  }

  function handleTextareaKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (!isStreaming && inputText.trim()) {
        event.currentTarget.form?.requestSubmit();
      }
    }
  }

  function handleCycleSpeed() {
    const idx = VOICE_SPEED_OPTIONS.indexOf(voiceRate);
    const next = VOICE_SPEED_OPTIONS[(idx + 1) % VOICE_SPEED_OPTIONS.length];
    onSelectVoiceRate(next);
  }

  const controlDock = (
    <div className="theme-transition inline-flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg)]/70 p-1.5 backdrop-blur-md shadow-xs">
      <label className="sr-only" htmlFor={`voice-lang-${placeholder}`}>
        Voice language
      </label>
      <select
        id={`voice-lang-${placeholder}`}
        aria-label="Voice language"
        value={voiceLang}
        disabled={isListening || isStreaming}
        onChange={(event) =>
          onSelectVoiceLang(event.target.value as VoiceLangCode)
        }
        className="theme-transition h-9 cursor-pointer rounded-full bg-[var(--surface)]/80 px-3.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-2)] focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-default disabled:opacity-45"
      >
        {VOICE_LANGUAGE_OPTIONS.map((opt) => (
          <option
            key={opt.code}
            value={opt.code}
            className="bg-[var(--surface)] text-[var(--text)]"
          >
            {opt.label}
          </option>
        ))}
      </select>

      <button
        type="button"
        onClick={onToggleMute}
        aria-pressed={isMuted}
        aria-label={isMuted ? "Turn voice replies on" : "Mute voice replies"}
        className="theme-transition inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        style={{
          color: isMuted ? "var(--text-muted)" : "var(--text)",
          backgroundColor: isMuted
            ? "transparent"
            : "color-mix(in srgb, var(--accent) 14%, transparent)",
        }}
      >
        {isMuted ? (
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-3.5 w-3.5"
          >
            <path d="M11 5 6 9H2v6h4l5 4V5Z" />
            <line x1="22" x2="16" y1="9" y2="15" />
            <line x1="16" x2="22" y1="9" y2="15" />
          </svg>
        ) : (
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-3.5 w-3.5"
            style={{ color: isSpeaking ? "var(--accent-2)" : "var(--accent)" }}
          >
            <path d="M11 5 6 9H2v6h4l5 4V5Z" />
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
          </svg>
        )}
        <span>{isMuted ? "Muted" : "Voice on"}</span>
      </button>

      {voiceSupported && (
        <button
          type="button"
          onClick={onToggleAutoListen}
          aria-pressed={autoListen}
          title="Automatically listen again after assistant finishes speaking"
          className="theme-transition inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          style={
            autoListen
              ? {
                  backgroundColor:
                    "color-mix(in srgb, var(--accent-2) 15%, transparent)",
                  color: "var(--text)",
                }
              : {
                  color: "var(--text-muted)",
                }
          }
        >
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full"
            style={{
              backgroundColor: autoListen
                ? "var(--accent-2)"
                : "var(--text-muted)",
            }}
          />
          <span>Auto-listen</span>
        </button>
      )}

      {!isMuted && (
        <button
          type="button"
          onClick={handleCycleSpeed}
          title="Cycle assistant speech speed"
          aria-label={`Speech speed ${voiceRate}x`}
          className="theme-transition inline-flex h-9 cursor-pointer items-center rounded-full px-3 text-xs font-semibold tabular-nums text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          {voiceRate}x
        </button>
      )}

      {voiceSupported && (
        <button
          type="button"
          onClick={() => setTypingOpen((prev) => !prev)}
          disabled={isListening}
          className="theme-transition inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-default disabled:opacity-45"
        >
          {typingOpen ? (
            <>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-3.5 w-3.5"
              >
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              </svg>
              <span>Voice view</span>
            </>
          ) : (
            <>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-3.5 w-3.5"
              >
                <rect x="2" y="6" width="20" height="12" rx="2" />
                <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8" />
              </svg>
              <span>Type</span>
            </>
          )}
        </button>
      )}
    </div>
  );

  const quietMicNotice = isListening && noSoundHeard && (
    <p
      role="status"
      className="rounded-full border border-amber-400/35 bg-amber-500/10 px-4 py-1.5 text-center text-xs font-medium text-amber-200 sm:text-sm"
    >
      Sound is not being heard — check your microphone or speak louder.
    </p>
  );

  return (
    <div className="mt-4 space-y-3">
      {!isSecureOrigin && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-400/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200 sm:text-sm"
        >
          Microphone requires <strong>http://localhost:5173</strong> or{" "}
          <strong>HTTPS</strong> (currently{" "}
          <code>{typeof window !== "undefined" ? window.location.origin : ""}</code>
          ).
        </div>
      )}

      {!voiceSupported && (
        <p className="rounded-2xl border border-[var(--border)] bg-[var(--bg)]/60 px-4 py-2 text-xs text-[var(--text-muted)] sm:text-sm">
          Voice works best in Chrome or Edge. You can still type.
        </p>
      )}

      {noVoiceHint && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs text-[var(--text-muted)] sm:text-sm"
          style={{
            borderColor: "color-mix(in srgb, var(--accent) 32%, var(--border))",
            backgroundColor: "color-mix(in srgb, var(--accent) 8%, var(--bg))",
          }}
        >
          <span>{noVoiceHint}</span>
          <button
            type="button"
            onClick={onDismissNoVoiceHint}
            className="cursor-pointer rounded-full px-3 py-1 text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-2)]"
          >
            Got it
          </button>
        </div>
      )}

      {voiceError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-400/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
        >
          <div className="min-w-0 flex-1 space-y-1">
            <p className="font-semibold text-rose-200">{voiceError.message}</p>
            {voiceError.fix && (
              <p className="text-xs text-rose-300/90 sm:text-sm">{voiceError.fix}</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {voiceError.code !== "unsupported" && (
              <button
                type="button"
                onClick={onRetryListening}
                className="min-h-9 cursor-pointer rounded-full border border-rose-300/40 bg-rose-500/20 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-500/30"
              >
                Try again
              </button>
            )}
            <button
              type="button"
              onClick={onDismissVoiceError}
              className="min-h-9 cursor-pointer rounded-full px-3 py-1.5 text-xs text-rose-200/80 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {!showTextBar ? (
        /* Voice-First Primary Control */
        <div className="flex flex-col items-center gap-3.5 pt-2">
          {isListening && inputText.trim() && (
            <div className="max-w-2xl rounded-2xl border border-[var(--border)] bg-[var(--bg)]/85 px-5 py-3 text-center text-base text-[var(--text)] shadow-sm">
              &ldquo;{inputText}&rdquo;
            </div>
          )}

          {quietMicNotice}

          <div className="relative inline-flex items-center justify-center">
            {isListening && (
              <>
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 rounded-full border-2 transition-all duration-75 motion-reduce:hidden ${
                    voiceLevel > 0.02 ? "" : "mic-pulse-ring"
                  }`}
                  style={{
                    borderColor: "var(--accent)",
                    borderWidth: `${2 + voiceLevel * 3.5}px`,
                    transform:
                      voiceLevel > 0.02
                        ? `scale(${1.14 + voiceLevel * 0.88})`
                        : undefined,
                    opacity:
                      voiceLevel > 0.02 ? 0.32 + voiceLevel * 0.68 : undefined,
                  }}
                />
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 rounded-full border transition-all duration-75 motion-reduce:hidden ${
                    voiceLevel > 0.02 ? "" : "mic-pulse-ring"
                  }`}
                  style={{
                    animationDelay: voiceLevel > 0.02 ? undefined : "0.7s",
                    borderColor: "var(--accent-2)",
                    borderWidth: `${1.5 + voiceLevel * 2.5}px`,
                    transform:
                      voiceLevel > 0.02
                        ? `scale(${1.06 + voiceLevel * 0.55})`
                        : undefined,
                    opacity:
                      voiceLevel > 0.02 ? 0.38 + voiceLevel * 0.62 : undefined,
                  }}
                />
              </>
            )}

            {isStreaming ? (
              <button
                type="button"
                aria-label="Stop generating"
                title="Stop response"
                onClick={() => {
                  onInterruptSpeech();
                  onStopStreaming();
                }}
                className="theme-transition relative inline-flex h-20 w-20 cursor-pointer items-center justify-center rounded-full border border-rose-400/50 bg-rose-500/20 text-white shadow-lg hover:bg-rose-500/30 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-rose-400"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="h-7 w-7 text-rose-200"
                >
                  <rect x="6" y="6" width="12" height="12" rx="2.5" />
                </svg>
              </button>
            ) : (
              <button
                type="button"
                aria-pressed={isListening}
                aria-label={isListening ? "Stop listening" : "Start voice input"}
                onClick={onToggleListening}
                className="theme-transition relative inline-flex h-20 w-20 cursor-pointer items-center justify-center rounded-full text-white shadow-lg hover:scale-[1.03] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
                style={{
                  background: accentGradient,
                  transform: isListening
                    ? `scale(${1 + voiceLevel * 0.2})`
                    : undefined,
                  boxShadow: isListening
                    ? `0 0 0 ${4 + voiceLevel * 14}px color-mix(in srgb, var(--accent) ${28 + Math.round(voiceLevel * 40)}%, transparent), 0 18px 46px -8px color-mix(in srgb, var(--accent) 60%, transparent)`
                    : "0 16px 36px -10px color-mix(in srgb, var(--accent) 45%, transparent)",
                }}
              >
                {isListening ? (
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    className="h-7 w-7"
                  >
                    <rect x="6.5" y="6.5" width="11" height="11" rx="2.5" />
                  </svg>
                ) : (
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-8 w-8"
                  >
                    <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                    <path d="M12 19v3" />
                  </svg>
                )}
              </button>
            )}
          </div>

          <p className="text-sm font-medium text-[var(--text-muted)]">
            {isStreaming
              ? "Generating reply — tap to stop"
              : isListening
                ? "Listening..."
                : isSpeaking
                  ? "Speaking — tap mic to interrupt"
                  : "Tap the mic and speak"}
          </p>

          {controlDock}
        </div>
      ) : (
        /* Typing / Paste Composer */
        <div className="space-y-3">
          <div className="flex justify-center">{quietMicNotice}</div>

          <form
            onSubmit={onSubmit}
            className="flex flex-wrap items-end gap-2.5 sm:flex-nowrap sm:gap-3"
          >
            <div className="flex min-w-[220px] flex-1 items-end gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg)]/85 px-4 py-2 focus-within:border-[var(--accent)]">
              <textarea
                rows={1}
                value={inputText}
                onKeyDown={handleTextareaKeyDown}
                onChange={(event) => {
                  if (isSpeaking) {
                    onInterruptSpeech();
                  }
                  onInputChange(event.target.value);
                }}
                disabled={isStreaming}
                maxLength={2000}
                placeholder={isListening ? "Listening... speak now" : placeholder}
                className="max-h-36 min-h-10 flex-1 resize-y bg-transparent py-2 text-base text-[var(--text)] placeholder:text-[var(--text-muted)] focus:outline-none disabled:cursor-default disabled:opacity-45"
              />
              <button
                type="button"
                onClick={() => void handlePasteFromClipboard()}
                disabled={isStreaming}
                title="Paste from clipboard"
                aria-label="Paste from clipboard"
                className="mb-1 inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] disabled:cursor-default disabled:opacity-40"
              >
                <span>Paste</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              {isStreaming ? (
                <button
                  type="button"
                  onClick={() => {
                    onInterruptSpeech();
                    onStopStreaming();
                  }}
                  aria-label="Stop generating"
                  title="Stop generating"
                  className="theme-transition inline-flex h-14 w-14 shrink-0 cursor-pointer items-center justify-center rounded-full border border-rose-400/50 bg-rose-500/20 text-rose-200 shadow-sm hover:bg-rose-500/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    className="h-5 w-5"
                  >
                    <rect x="6" y="6" width="12" height="12" rx="2" />
                  </svg>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!inputText.trim()}
                  aria-label="Send message"
                  title="Send message"
                  className="theme-transition inline-flex h-14 w-14 shrink-0 cursor-pointer items-center justify-center rounded-full text-white shadow-sm hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-default disabled:opacity-35"
                  style={{ background: accentGradient }}
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-5 w-5"
                  >
                    <path d="M12 19V5" />
                    <path d="m5 12 7-7 7 7" />
                  </svg>
                </button>
              )}

              {voiceSupported && (
                <div className="relative inline-flex shrink-0 items-center justify-center">
                  {isListening && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 rounded-full border-2 transition-all duration-75 motion-reduce:hidden ${
                        voiceLevel > 0.02 ? "" : "mic-pulse-ring"
                      }`}
                      style={{
                        borderColor: "var(--accent)",
                        transform:
                          voiceLevel > 0.02
                            ? `scale(${1.12 + voiceLevel * 0.72})`
                            : undefined,
                      }}
                    />
                  )}
                  <button
                    type="button"
                    disabled={isStreaming}
                    aria-pressed={isListening}
                    aria-label={isListening ? "Stop listening" : "Start voice input"}
                    onClick={onToggleListening}
                    className="theme-transition relative inline-flex h-14 w-14 shrink-0 cursor-pointer items-center justify-center rounded-full text-white shadow-md hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-default disabled:opacity-40"
                    style={{
                      background: accentGradient,
                      transform: isListening
                        ? `scale(${1 + voiceLevel * 0.16})`
                        : undefined,
                      boxShadow: isListening
                        ? `0 0 0 ${4 + voiceLevel * 8}px color-mix(in srgb, var(--accent) 32%, transparent)`
                        : undefined,
                    }}
                  >
                    {isListening ? (
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                        className="h-5 w-5"
                      >
                        <rect x="6.5" y="6.5" width="11" height="11" rx="2.5" />
                      </svg>
                    ) : (
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="h-6 w-6"
                      >
                        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                        <path d="M12 19v3" />
                      </svg>
                    )}
                  </button>
                </div>
              )}
            </div>
          </form>

          <div className="flex justify-center">{controlDock}</div>
        </div>
      )}
    </div>
  );
}
