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

      {/* Main glassy sphere (morphs into abstract liquid shape while thinking) */}
      <div
        className={`theme-transition relative h-full w-full overflow-hidden ${stateClass}`}
        style={{
          borderRadius: state === "thinking" ? undefined : "9999px",
          background: baseBackground,
          boxShadow: `0 14px 34px -8px ${glowColor}, inset 0 2px 6px rgba(255,255,255,0.45), inset 0 -6px 14px rgba(0,0,0,0.22)`,
        }}
      >
        {/* Gentle inner fluid color drift */}
        <div
          aria-hidden="true"
          className="orb-color-flow pointer-events-none absolute inset-0 rounded-[inherit] opacity-75"
          style={{
            background: isHub
              ? "radial-gradient(circle at 35% 35%, var(--brand-1), transparent 62%), radial-gradient(circle at 70% 70%, var(--brand-3), transparent 60%)"
              : colors
                ? `radial-gradient(circle at 35% 35%, ${colors[0]}, transparent 62%), radial-gradient(circle at 70% 70%, ${colors[1]}, transparent 60%)`
                : "radial-gradient(circle at 35% 35%, var(--accent), transparent 62%), radial-gradient(circle at 70% 70%, var(--accent-2), transparent 60%)",
            mixBlendMode: "soft-light",
          }}
        />

        {/* Apple Siri-style overlapping luminous fluid waves while thinking */}
        {state === "thinking" && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
            <div
              className="siri-wave-1 absolute -inset-2 rounded-full"
              style={{
                background: isHub
                  ? "radial-gradient(ellipse 68% 48% at 45% 50%, rgba(160, 120, 255, 0.9), transparent 72%)"
                  : colors
                    ? `radial-gradient(ellipse 68% 48% at 45% 50%, ${colors[0]}, transparent 72%)`
                    : "radial-gradient(ellipse 68% 48% at 45% 50%, var(--accent), transparent 72%)",
                mixBlendMode: "screen",
                filter: "blur(8px)",
              }}
            />
            <div
              className="siri-wave-2 absolute -inset-2 rounded-full"
              style={{
                background: isHub
                  ? "radial-gradient(ellipse 66% 46% at 55% 50%, rgba(54, 214, 158, 0.9), transparent 72%)"
                  : colors
                    ? `radial-gradient(ellipse 66% 46% at 55% 50%, ${colors[1]}, transparent 72%)`
                    : "radial-gradient(ellipse 66% 46% at 55% 50%, var(--accent-2), transparent 72%)",
                mixBlendMode: "screen",
                filter: "blur(8px)",
              }}
            />
            <div
              className="siri-wave-3 absolute inset-2 rounded-full"
              style={{
                background:
                  "radial-gradient(ellipse 60% 42% at 50% 50%, rgba(255, 255, 255, 0.85), transparent 72%)",
                mixBlendMode: "screen",
                filter: "blur(6px)",
              }}
            />
          </div>
        )}

        {/* Specular glass reflection */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit]"
          style={{
            background:
              "radial-gradient(circle at 32% 24%, rgba(255,255,255,0.58) 0%, rgba(255,255,255,0.14) 32%, transparent 62%)",
          }}
        />
      </div>
    </div>
  );
}
