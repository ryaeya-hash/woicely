/** Spiral coil top binding & inline moving pen visuals for Ticksy's notepad. */

interface SpiralRingsSvgProps {
  ringColor?: string;
}

export function SpiralRingsSvg({ ringColor = "#1E293B" }: SpiralRingsSvgProps) {
  const coils = Array.from({ length: 12 }, (_, idx) => idx);
  return (
    <div className="ticksy-spiral-bar" aria-hidden="true">
      <svg
        viewBox="0 0 600 42"
        preserveAspectRatio="none"
        className="ticksy-spiral-svg"
      >
        {coils.map((idx) => {
          const x = 28 + idx * 50;
          return (
            <g key={idx}>
              <circle cx={x + 8} cy="32" r="5" fill={ringColor} opacity="0.35" />
              <path
                d={`M ${x - 2} 33 C ${x - 6} 6, ${x + 18} 6, ${x + 10} 33`}
                fill="none"
                stroke={ringColor}
                strokeWidth="3.6"
                strokeLinecap="round"
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

interface TicksyInlineMovingPenProps {
  inkColor: string;
  isWriting: boolean;
}

/**
 * Small fountain/gel pen rendered right beside the trailing tip of live words on
 * the ruled paper line so it glides & tilts like writing on real paper.
 */
export function TicksyInlineMovingPen({
  inkColor,
  isWriting,
}: TicksyInlineMovingPenProps) {
  return (
    <span
      className={`ticksy-inline-pen ${isWriting ? "writing" : ""}`}
      aria-hidden="true"
    >
      <svg width="26" height="26" viewBox="0 0 48 48" fill="none">
        <g transform="rotate(-34 24 24)">
          <rect
            x="19"
            y="6"
            width="10"
            height="24"
            rx="4"
            fill="url(#ticksyMiniPenBarrel)"
            stroke="#0F172A"
            strokeWidth="2.1"
          />
          <rect
            x="21.5"
            y="10"
            width="2.2"
            height="13"
            rx="1"
            fill="#FFFFFF"
            opacity="0.5"
          />
          <path
            d="M19 30 L29 30 L24 41 Z"
            fill="#FDE68A"
            stroke="#0F172A"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <circle cx="24" cy="40" r="2.8" fill={inkColor} />
        </g>
        <defs>
          <linearGradient
            id="ticksyMiniPenBarrel"
            x1="19"
            y1="6"
            x2="29"
            y2="30"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#4F6BF7" />
            <stop offset="1" stopColor="#00DFF0" />
          </linearGradient>
        </defs>
      </svg>
    </span>
  );
}
