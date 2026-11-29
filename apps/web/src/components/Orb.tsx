export type OrbState = "idle" | "listening" | "thinking";

interface OrbProps {
  state?: OrbState;
  variant?: "agent" | "hub";
  size?: "sm" | "md" | "lg";
  /** Optional explicit colors for previewing an inactive agent's orb (e.g., on cards). */
  colors?: [string, string];
  orbBackground?: string;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<OrbProps["size"]>, string> = {
  sm: "h-11 w-11",
  md: "h-20 w-20",
  lg: "h-32 w-32",
};

/**
 * Reusable glassy gradient orb with idle, listening, and thinking states.
 */
export function Orb({
  state = "idle",
  variant = "agent",
  size = "md",
  colors,
  orbBackground,
  className = "",
}: OrbProps) {
  const isHub = variant === "hub";

  const baseBackground = isHub
    ? "radial-gradient(circle at 30% 28%, rgba(255,255,255,0.45), transparent 45%), linear-gradient(160deg, var(--hub-from) 0%, #4b7cf3 48%, var(--hub-to) 100%)"
    : orbBackground
      ? orbBackground
      : colors
        ? `radial-gradient(circle at 32% 28%, rgba(255,255,255,0.5), transparent 48%), linear-gradient(145deg, ${colors[0]}, ${colors[1]})`
        : "radial-gradient(circle at 32% 28%, rgba(255,255,255,0.45), transparent 48%), linear-gradient(145deg, var(--accent), var(--accent-2))";

  const glowColor = isHub
    ? "rgba(100, 37, 230, 0.28)"
    : colors
      ? `${colors[0]}44`
      : "color-mix(in srgb, var(--accent) 32%, transparent)";

  const stateClass =
    state === "listening"
      ? "orb-listening"
      : state === "thinking"
        ? "orb-thinking"
        : "orb-idle";

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center ${SIZE_CLASSES[size]} ${className}`}
      aria-label={`Assistant orb (${state})`}
    >
      {/* Ambient pulse rings when listening */}
      {state === "listening" && (
        <>
          <span
            aria-hidden="true"
            className="orb-ring pointer-events-none absolute inset-0 rounded-full border-2"
            style={{
              borderColor: isHub
                ? "var(--hub-to)"
                : colors
                  ? colors[0]
                  : "var(--accent)",
            }}
          />
          <span
            aria-hidden="true"
            className="orb-ring pointer-events-none absolute inset-0 rounded-full border"
            style={{
              animationDelay: "0.65s",
              borderColor: isHub
                ? "var(--hub-from)"
                : colors
                  ? colors[1]
                  : "var(--accent-2)",
            }}
          />
        </>
      )}

      {/* Main glassy sphere */}
      <div
        className={`theme-transition relative h-full w-full overflow-hidden rounded-full ${stateClass}`}
        style={{
          background: baseBackground,
          boxShadow: `0 14px 34px -8px ${glowColor}, inset 0 2px 6px rgba(255,255,255,0.45), inset 0 -6px 14px rgba(0,0,0,0.22)`,
        }}
      >
        {/* Slowly swirling inner color layer */}
        <div
          aria-hidden="true"
          className="orb-color-flow pointer-events-none absolute inset-0 rounded-full opacity-75"
          style={{
            background: isHub
              ? "conic-gradient(from 0deg at 45% 45%, var(--brand-1), var(--brand-2), var(--brand-3), #7c4dff, var(--brand-1))"
              : colors
                ? `conic-gradient(from 0deg at 45% 45%, ${colors[0]}, ${colors[1]}, rgba(255,255,255,0.35), ${colors[0]})`
                : "conic-gradient(from 0deg at 45% 45%, var(--accent), var(--accent-2), rgba(255,255,255,0.35), var(--accent))",
            mixBlendMode: "soft-light",
          }}
        />

        {/* Rotating prismatic highlight while thinking */}
        {state === "thinking" && (
          <div
            aria-hidden="true"
            className="orb-thinking-sheen pointer-events-none absolute -inset-2 rounded-full opacity-75"
            style={{
              background:
                "conic-gradient(from 0deg, transparent 0deg, rgba(255,255,255,0.65) 70deg, transparent 150deg, rgba(255,255,255,0.25) 240deg, transparent 360deg)",
            }}
          />
        )}

        {/* Specular glass reflection */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{
            background:
              "radial-gradient(circle at 32% 24%, rgba(255,255,255,0.58) 0%, rgba(255,255,255,0.14) 32%, transparent 62%)",
          }}
        />
      </div>
    </div>
  );
}
