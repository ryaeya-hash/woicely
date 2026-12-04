import { useEffect, useState } from "react";

export type OrbState = "idle" | "listening" | "thinking" | "speaking";

interface OrbProps {
  state?: OrbState;
  /** Normalized audio loudness (0..1) used to morph the Orb shape and signal rings. */
  intensity?: number;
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
 * Reusable 3D satin-matte luminous sphere orb whose shape and outer signal rings
 * morph dynamically according to voice intensity while listening.
 */
export function Orb({
  state = "idle",
  intensity = 0,
  variant = "agent",
  size = "md",
  colors,
  orbBackground,
  className = "",
}: OrbProps) {
  const isHub = variant === "hub";
  const clampedLevel = Math.max(0, Math.min(1, intensity));
  const hasLiveMeter = state === "listening" && clampedLevel > 0.015;
  const [phase, setPhase] = useState(0);

  // Smooth organic phase modulation only while active sound is arriving.
  useEffect(() => {
    if (!hasLiveMeter) {
      return;
    }
    let rafId = 0;
    const step = (now: number) => {
      setPhase(now * 0.0085);
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [hasLiveMeter]);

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
      ? hasLiveMeter
        ? ""
        : "orb-listening"
      : state === "thinking"
        ? "orb-thinking"
        : state === "speaking"
          ? "orb-speaking"
          : "orb-idle";

  const ringColorA = isHub
    ? "var(--hub-to)"
    : colors
      ? colors[0]
      : "var(--accent)";
  const ringColorB = isHub
    ? "var(--hub-from)"
    : colors
      ? colors[1]
      : "var(--accent-2)";

  // Dynamic asymmetric liquid border-radius & squash/stretch scaled by voice loudness.
  let dynamicBorderRadius: string | undefined;
  let dynamicTransform: string | undefined;
  if (hasLiveMeter) {
    const warp = clampedLevel * 20;
    const r1 = Math.round(50 + Math.sin(phase) * warp);
    const r2 = Math.round(50 - Math.sin(phase + 1.2) * warp);
    const r3 = Math.round(50 + Math.cos(phase * 1.3) * warp);
    const r4 = Math.round(50 - Math.cos(phase * 0.9) * warp);
    const v1 = Math.round(50 + Math.cos(phase * 1.15) * warp);
    const v2 = Math.round(50 - Math.sin(phase * 1.25) * warp);
    const v3 = Math.round(50 + Math.sin(phase * 0.85) * warp);
    const v4 = Math.round(50 - Math.cos(phase * 1.4) * warp);
    dynamicBorderRadius = `${r1}% ${r2}% ${r3}% ${r4}% / ${v1}% ${v2}% ${v3}% ${v4}%`;

    const baseScale = 1 + clampedLevel * 0.28;
    const stretch = Math.sin(phase * 1.4) * clampedLevel * 0.08;
    dynamicTransform = `scale(${(baseScale + stretch).toFixed(3)}, ${(baseScale - stretch).toFixed(3)})`;
  }

  const ringAScale = 1.12 + clampedLevel * 0.95;
  const ringBScale = 1.05 + clampedLevel * 0.62;

  return (
    <div
      data-kit="orb"
      data-state={state}
      className={`relative inline-flex shrink-0 items-center justify-center ${SIZE_CLASSES[size]} ${className}`}
      aria-label={`Assistant orb (${state})`}
    >
      {/* Dynamic intensity-reactive signal rings while listening */}
      {state === "listening" && (
        <>
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 rounded-full transition-all duration-150 motion-reduce:hidden ${
              hasLiveMeter ? "" : "orb-ring"
            }`}
            style={{
              borderStyle: "solid",
              borderWidth: hasLiveMeter ? `${2 + clampedLevel * 4.5}px` : "2px",
              borderColor: ringColorA,
              borderRadius: hasLiveMeter ? dynamicBorderRadius : undefined,
              opacity: hasLiveMeter ? 0.3 + clampedLevel * 0.7 : undefined,
              transform: hasLiveMeter ? `scale(${ringAScale})` : undefined,
              boxShadow: hasLiveMeter
                ? `0 0 ${24 + clampedLevel * 58}px ${ringColorA}`
                : undefined,
            }}
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 rounded-full transition-all duration-150 motion-reduce:hidden ${
              hasLiveMeter ? "" : "orb-ring"
            }`}
            style={{
              borderStyle: "solid",
              borderWidth: hasLiveMeter ? `${1.5 + clampedLevel * 3}px` : "1px",
              animationDelay: hasLiveMeter ? undefined : "0.65s",
              borderColor: ringColorB,
              borderRadius: hasLiveMeter ? dynamicBorderRadius : undefined,
              opacity: hasLiveMeter ? 0.36 + clampedLevel * 0.64 : undefined,
              transform: hasLiveMeter ? `scale(${ringBScale})` : undefined,
              boxShadow: hasLiveMeter
                ? `0 0 ${16 + clampedLevel * 38}px ${ringColorB}`
                : undefined,
            }}
          />
        </>
      )}

      {/* Ambient pulse rings when speaking */}
      {state === "speaking" && (
        <>
          <span
            aria-hidden="true"
            className="orb-ring pointer-events-none absolute inset-0 rounded-full border-2"
            style={{ borderColor: ringColorA }}
          />
          <span
            aria-hidden="true"
            className="orb-ring pointer-events-none absolute inset-0 rounded-full border"
            style={{
              animationDelay: "0.45s",
              borderColor: ringColorB,
            }}
          />
        </>
      )}

      {/* Main velvety 3D satin sphere (morphs shape with voice loudness or thinking state) */}
      <div
        className={`theme-transition relative h-full w-full overflow-hidden ${stateClass}`}
        style={{
          borderRadius:
            state === "thinking"
              ? undefined
              : hasLiveMeter
                ? dynamicBorderRadius
                : "9999px",
          background: baseBackground,
          transform: hasLiveMeter ? dynamicTransform : undefined,
          transition: hasLiveMeter
            ? "transform 75ms ease-out, border-radius 90ms ease-out, box-shadow 75ms ease-out"
            : undefined,
          boxShadow: hasLiveMeter
            ? `0 ${20 + clampedLevel * 20}px ${50 + clampedLevel * 44}px -8px ${glowColor}, 0 0 ${26 + clampedLevel * 48}px -4px ${ringColorA}, inset 0 -10px 22px rgba(4, 4, 16, 0.34)`
            : `0 22px 54px -12px ${glowColor}, 0 0 28px -8px ${glowColor}, inset 0 -10px 22px rgba(4, 4, 16, 0.34)`,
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

        {/* Overlapping luminous waves while thinking or reacting to strong voice */}
        {(state === "thinking" || hasLiveMeter) && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
            style={
              hasLiveMeter
                ? { opacity: Math.min(1, 0.25 + clampedLevel * 0.75) }
                : undefined
            }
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
