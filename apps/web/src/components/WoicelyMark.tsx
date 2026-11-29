interface WoicelyMarkProps {
  className?: string;
  animate?: boolean;
}

/**
 * Inline SVG Woicely mark: W-joined rounded waveform bars + cursive "ly".
 */
export function WoicelyMark({
  className = "w-full max-w-[340px]",
  animate = true,
}: WoicelyMarkProps) {
  return (
    <svg
      viewBox="0 0 360 220"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Woicely waveform logo"
      className={className}
    >
      {/* Left W-joined waveform bars */}
      <g className={animate ? "eq-bar eq-bar-1" : undefined}>
        <path
          d="M34 90V130L60 146L86 130M60 70V146M86 54V156"
          stroke="#FFFFFF"
          strokeWidth="16"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>

      {/* Center and right equalizer bars */}
      <rect
        x="110"
        y="24"
        width="16"
        height="164"
        rx="8"
        fill="#FFFFFF"
        className={animate ? "eq-bar eq-bar-2" : undefined}
      />
      <rect
        x="142"
        y="48"
        width="16"
        height="116"
        rx="8"
        fill="#FFFFFF"
        className={animate ? "eq-bar eq-bar-3" : undefined}
      />
      <rect
        x="173"
        y="68"
        width="16"
        height="72"
        rx="8"
        fill="#FFFFFF"
        className={animate ? "eq-bar eq-bar-4" : undefined}
      />
      <rect
        x="202"
        y="84"
        width="15"
        height="38"
        rx="7.5"
        fill="#FFFFFF"
        className={animate ? "eq-bar eq-bar-5" : undefined}
      />

      {/* Cursive "ly" */}
      <path
        d="M230 108C242 94 258 58 253 40C249 27 236 37 236 62C236 96 240 133 255 135C266 136 274 114 277 96C274 116 276 135 289 135C301 135 311 114 316 95C312 126 306 168 292 188C282 202 267 195 270 176C274 152 308 124 334 98"
        stroke="#FFFFFF"
        strokeWidth="9.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={animate ? "ly-stroke" : undefined}
      />
    </svg>
  );
}
