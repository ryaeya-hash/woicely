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
  sm: "h-12 w-12",
  md: "h-24 w-24",
  lg: "h-36 w-36 sm:h-40 sm:w-40",
};

/**
 * Reusable 3D satin-matte luminous sphere orb with idle, listening, and thinking states.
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
    ? "linear-gradient(150deg, var(--hub-from) 0%, #5875f2 48%, var(--hub-to) 100%)"
    : colors
      ? `linear-gradient(148deg, ${colors[0]} 0%, ${colors[1]} 100%)`
      : orbBackground
        ? orbBackground
        : "linear-gradient(148deg, var(--accent) 0%, var(--accent-2) 100%)";

  const glowColor = isHub
    ? "rgba(98, 48, 224, 0.34)"
    : colors
      ? `${colors[0]}48`
      : "color-mix(in srgb, var(--accent) 34%, transparent)";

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

      {/* Main velvety 3D satin sphere (morphs smoothly while thinking) */}
      <div
        className={`theme-transition relative h-full w-full overflow-hidden ${stateClass}`}
        style={{
          borderRadius: state === "thinking" ? undefined : "9999px",
          background: baseBackground,
          boxShadow: `0 22px 54px -12px ${glowColor}, 0 0 28px -8px ${glowColor}, inset 0 -10px 22px rgba(4, 4, 16, 0.34)`,
        }}
      >
        {/* Gentle inner color drift */}
        <div
          aria-hidden="true"
          className="orb-color-flow pointer-events-none absolute inset-0 rounded-[inherit] opacity-65"
          style={{
            background: isHub
              ? "radial-gradient(circle at 38% 36%, var(--brand-1), transparent 64%), radial-gradient(circle at 68% 70%, var(--brand-3), transparent 62%)"
              : colors
                ? `radial-gradient(circle at 38% 36%, ${colors[0]}, transparent 64%), radial-gradient(circle at 68% 70%, ${colors[1]}, transparent 62%)`
                : "radial-gradient(circle at 38% 36%, var(--accent), transparent 64%), radial-gradient(circle at 68% 70%, var(--accent-2), transparent 62%)",
            mixBlendMode: "soft-light",
          }}
        />

        {/* Overlapping luminous waves while thinking */}
        {state === "thinking" && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
          >
            <div
              className="siri-wave-1 absolute -inset-2 rounded-full"
              style={{
                background: isHub
                  ? "radial-gradient(ellipse 68% 48% at 45% 50%, rgba(160, 120, 255, 0.88), transparent 72%)"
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
                  ? "radial-gradient(ellipse 66% 46% at 55% 50%, rgba(54, 214, 158, 0.88), transparent 72%)"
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
                  "radial-gradient(ellipse 60% 42% at 50% 50%, rgba(255, 255, 255, 0.82), transparent 72%)",
                mixBlendMode: "screen",
                filter: "blur(6px)",
              }}
            />
          </div>
        )}

        {/* Diffused matte-satin top-left studio lighting */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit]"
          style={{
            background:
              "radial-gradient(circle at 28% 24%, rgba(255, 255, 255, 0.46) 0%, rgba(255, 255, 255, 0.16) 36%, rgba(255, 255, 255, 0) 68%)",
          }}
        />

        {/* Velvety bottom-right spherical depth shadow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit]"
          style={{
            background:
              "radial-gradient(circle at 74% 78%, rgba(4, 4, 14, 0.42) 0%, rgba(4, 4, 14, 0.14) 40%, transparent 74%)",
          }}
        />
      </div>
    </div>
  );
}
