export type VoiceMicState = "idle" | "listening" | "thinking" | "speaking";

export interface VoiceMicProps {
  /** Unified voice/agent state synchronized with the Orb. */
  state: VoiceMicState;
  /** Normalized microphone amplitude in [0, 1] used for live pulse rings. */
  voiceLevel?: number;
  /** Theme gradient string sourced from agent manifest colours. */
  accentGradient?: string;
  /** Optional mic animation preset ("default" | "waveform" | "halo"). */
  variant?: string | null;
  /** Start or stop voice listening. */
  onToggleListening: () => void;
  /** Stop an in-flight response while in thinking state. */
  onStopStreaming?: () => void;
  /** Disable interactions when voice input is unsupported or locked. */
  disabled?: boolean;
}

const WAVE_BAR_FACTORS = [0.45, 0.78, 1.0, 0.72, 0.5];

/**
 * Shared microphone button used by default across assistants and customizable via
 * manifest `voice.micVariant` ("default" | "waveform" | "halo") or custom React components.
 */
export function VoiceMic({
  state,
  voiceLevel = 0,
  accentGradient = "linear-gradient(135deg, var(--accent), var(--accent-2))",
  variant,
  onToggleListening,
  onStopStreaming,
  disabled = false,
}: VoiceMicProps) {
  const isListening = state === "listening";
  const isThinking = state === "thinking";
  const isSpeaking = state === "speaking";
  const clampedLevel = Math.max(0, Math.min(1, voiceLevel));
  const resolvedVariant = (variant ?? "default").trim().toLowerCase() || "default";

  return (
    <div
      data-kit="voice-mic"
      data-state={state}
      data-variant={resolvedVariant}
      className="relative inline-flex shrink-0 items-center justify-center"
    >
      {isListening && (
        <>
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 rounded-full border-2 transition-all duration-150 motion-reduce:hidden ${
              clampedLevel > 0.02 ? "" : "mic-pulse-ring"
            }`}
            style={{
              borderColor: "var(--accent)",
              borderWidth: `${2 + clampedLevel * 3.5}px`,
              transform:
                clampedLevel > 0.02
                  ? `scale(${1.14 + clampedLevel * 0.88})`
                  : undefined,
              opacity:
                clampedLevel > 0.02 ? 0.32 + clampedLevel * 0.68 : undefined,
            }}
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 rounded-full border transition-all duration-150 motion-reduce:hidden ${
              clampedLevel > 0.02 ? "" : "mic-pulse-ring"
            }`}
            style={{
              animationDelay: clampedLevel > 0.02 ? undefined : "0.7s",
              borderColor: "var(--accent-2)",
              borderWidth: `${1.5 + clampedLevel * 2.5}px`,
              transform:
                clampedLevel > 0.02
                  ? `scale(${1.06 + clampedLevel * 0.55})`
                  : undefined,
              opacity:
                clampedLevel > 0.02 ? 0.38 + clampedLevel * 0.62 : undefined,
            }}
          />
        </>
      )}

      {resolvedVariant === "halo" && (isListening || isSpeaking || isThinking) && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-3 rounded-full border border-dashed animate-spin motion-reduce:animate-none"
          style={{
            borderColor: "var(--accent-2)",
            animationDuration: isThinking ? "2.4s" : "6s",
            opacity: 0.75,
          }}
        />
      )}

      {isThinking && onStopStreaming ? (
        <button
          type="button"
          aria-label="Stop generating"
          title="Stop response"
          onClick={onStopStreaming}
          className="theme-transition relative inline-flex h-16 w-16 shrink-0 cursor-pointer items-center justify-center rounded-full border border-rose-400/50 bg-rose-500/20 text-white shadow-lg hover:bg-rose-500/30 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-rose-400 sm:h-[72px] sm:w-[72px]"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="currentColor"
            className="h-6 w-6 text-rose-200"
          >
            <rect x="6" y="6" width="12" height="12" rx="2.5" />
          </svg>
        </button>
      ) : (
        <button
          type="button"
          disabled={disabled}
          aria-pressed={isListening}
          aria-label={isListening ? "Stop listening" : "Start voice input"}
          onClick={onToggleListening}
          className="theme-transition relative inline-flex h-16 w-16 shrink-0 cursor-pointer items-center justify-center rounded-full text-white shadow-lg hover:scale-[1.03] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)] disabled:cursor-default disabled:opacity-45 sm:h-[72px] sm:w-[72px]"
          style={{
            background: accentGradient,
            transform: isListening
              ? `scale(${1 + clampedLevel * 0.2})`
              : undefined,
            boxShadow: isListening
              ? `0 0 0 ${4 + clampedLevel * 14}px color-mix(in srgb, var(--accent) ${28 + Math.round(clampedLevel * 40)}%, transparent), 0 18px 46px -8px color-mix(in srgb, var(--accent) 60%, transparent)`
              : "0 16px 36px -10px color-mix(in srgb, var(--accent) 45%, transparent)",
          }}
        >
          {resolvedVariant === "waveform" && (isListening || isSpeaking) ? (
            <span
              data-kit="mic-waveform"
              aria-hidden="true"
              className="flex h-7 items-center gap-1"
            >
              {WAVE_BAR_FACTORS.map((factor, idx) => {
                const activity = isListening
                  ? Math.max(0.28, clampedLevel)
                  : 0.65;
                const heightPx = Math.round(8 + factor * activity * 18);
                return (
                  <span
                    key={idx}
                    className="w-1 rounded-full bg-white transition-all duration-100"
                    style={{ height: `${heightPx}px` }}
                  />
                );
              })}
            </span>
          ) : isListening ? (
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="currentColor"
              className="h-6 w-6"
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
              className="h-7 w-7 sm:h-8 sm:w-8"
            >
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <path d="M12 19v3" />
            </svg>
          )}
        </button>
      )}
    </div>
  );
}
