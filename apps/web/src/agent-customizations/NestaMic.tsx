import type { VoiceMicProps } from "../components/VoiceMic.tsx";

const CARE_WAVE_BARS = [0.5, 0.85, 1.0, 0.72];

/**
 * Calm, elder-friendly microphone control for Nesta.
 * Uses Nesta's ocean-teal accent cleanly with zero harsh neon glow, soft active pulse ring,
 * and generous tap sizing.
 */
export function NestaMic({
  state,
  voiceLevel = 0,
  accentGradient: _accentGradient,
  onToggleListening,
  onStopStreaming,
  disabled = false,
}: VoiceMicProps) {
  const isListening = state === "listening";
  const isThinking = state === "thinking";
  const isSpeaking = state === "speaking";
  const clampedLevel = Math.max(0, Math.min(1, voiceLevel));

  return (
    <div
      data-kit="voice-mic"
      data-agent-mic="nesta"
      data-state={state}
      className="relative inline-flex shrink-0 items-center justify-center"
    >
      {/* Calm, non-neon pulse border scaled gently with voice level */}
      {(isListening || isSpeaking) && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-2.5 rounded-full border-2 transition-transform duration-150 motion-reduce:transition-none"
          style={{
            borderColor: "var(--accent)",
            opacity: isListening ? 0.35 + clampedLevel * 0.45 : 0.35,
            transform: `scale(${1 + (isListening ? clampedLevel * 0.32 : 0.1)})`,
          }}
        />
      )}

      {isThinking && onStopStreaming ? (
        <button
          type="button"
          aria-label="Stop Nesta response"
          title="Stop response"
          onClick={onStopStreaming}
          className="theme-transition relative inline-flex h-[72px] w-[72px] shrink-0 cursor-pointer items-center justify-center rounded-full border border-rose-400/50 bg-rose-500/20 text-white shadow-md hover:bg-rose-500/30 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-rose-400 sm:h-20 sm:w-20"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="currentColor"
            className="h-7 w-7 text-rose-100"
          >
            <rect x="6" y="6" width="12" height="12" rx="3" />
          </svg>
        </button>
      ) : (
        <button
          type="button"
          disabled={disabled}
          aria-pressed={isListening}
          aria-label={isListening ? "Stop speaking with Nesta" : "Talk to Nesta"}
          onClick={onToggleListening}
          className="theme-transition relative inline-flex h-[72px] w-[72px] shrink-0 cursor-pointer items-center justify-center rounded-full text-white shadow-md hover:opacity-95 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)] disabled:cursor-default disabled:opacity-45 sm:h-20 sm:w-20"
          style={{
            backgroundColor: "var(--accent)",
            transform: isListening
              ? `scale(${1 + clampedLevel * 0.14})`
              : undefined,
          }}
        >
          {isSpeaking ? (
            <span
              data-kit="nesta-speaking-wave"
              aria-hidden="true"
              className="flex h-6 items-center gap-1"
            >
              {CARE_WAVE_BARS.map((factor, idx) => (
                <span
                  key={idx}
                  className="w-1 rounded-full bg-white animate-pulse"
                  style={{
                    height: `${Math.round(10 + factor * 14)}px`,
                    animationDelay: `${idx * 140}ms`,
                  }}
                />
              ))}
            </span>
          ) : isListening ? (
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="currentColor"
              className="h-7 w-7"
            >
              <rect x="6.5" y="6.5" width="11" height="11" rx="3" />
            </svg>
          ) : (
            <div className="relative flex items-center justify-center">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-8 w-8 sm:h-9 sm:w-9"
              >
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <path d="M12 19v3" />
              </svg>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="currentColor"
                className="absolute -right-2 -top-1.5 h-4 w-4 text-white"
              >
                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
              </svg>
            </div>
          )}
        </button>
      )}
    </div>
  );
}
