import { useEffect, useRef, useState } from "react";

interface NoteBloomStrokePenProps {
  inkColor: string;
  isWriting: boolean;
  /** Current character being written so the nib traces realistic letter shapes. */
  activeChar?: string;
}

interface StrokeOffset {
  x: number;
  y: number;
  tilt: number;
  dotFlash?: boolean;
}

const ROUND_CHARS = new Set(["o", "0", "a", "d", "g", "q", "c", "e", "p", "b"]);
const DOT_CHARS = new Set(["i", "j", "!", "?", ";", ":"]);
const STRAIGHT_CHARS = new Set(["l", "1", "h", "k", "|", "/"]);
const CROSS_CHARS = new Set(["t", "f", "+", "x"]);
const ARCH_CHARS = new Set(["m", "n", "u", "v", "w", "r"]);

/**
 * Compute real 2D nib motion for the active character:
 * - "o" circles smoothly round
 * - "i" strokes straight down, pauses briefly at the baseline, lifts, and dots above
 * - "t"/"f" strokes down then crosses horizontally
 * - arches/waves trace smooth cursive hills
 */
function computePenOffset(char: string, progress: number): StrokeOffset {
  const lower = (char || "").toLowerCase();
  const p = Math.max(0, Math.min(1, progress));

  if (DOT_CHARS.has(lower)) {
    // 0.00-0.44: straight line downward
    if (p < 0.44) {
      const k = p / 0.44;
      return { x: 0, y: -5 + k * 11, tilt: -2 };
    }
    // 0.44-0.62: brief millisecond pause at baseline before lifting
    if (p < 0.62) {
      return { x: 0, y: 6, tilt: -4 };
    }
    // 0.62-0.82: lift upward to dot height
    if (p < 0.82) {
      const k = (p - 0.62) / 0.2;
      return { x: 0, y: 6 - k * 15, tilt: 5 };
    }
    // 0.82-1.00: put crisp dot above stem
    const dotK = (p - 0.82) / 0.18;
    const dip = Math.sin(dotK * Math.PI) * 2.5;
    return { x: 0, y: -9 + dip, tilt: 0, dotFlash: dotK > 0.25 && dotK < 0.85 };
  }

  if (ROUND_CHARS.has(lower)) {
    // Start top-right and loop full circle counter-clockwise like handwriting "o"
    const angle = -Math.PI / 2 - p * Math.PI * 2;
    return {
      x: Math.cos(angle) * 7.5,
      y: Math.sin(angle) * 7.5,
      tilt: Math.sin(angle) * 8,
    };
  }

  if (CROSS_CHARS.has(lower)) {
    if (p < 0.55) {
      const k = p / 0.55;
      return { x: 0, y: -7 + k * 13, tilt: -3 };
    }
    if (p < 0.72) {
      const k = (p - 0.55) / 0.17;
      return { x: -5 * k, y: 6 - k * 8, tilt: 6 };
    }
    const k = (p - 0.72) / 0.28;
    return { x: -5 + k * 10, y: -2, tilt: 3 };
  }

  if (STRAIGHT_CHARS.has(lower)) {
    const down = p < 0.7 ? p / 0.7 : 1 - ((p - 0.7) / 0.3) * 0.25;
    return { x: p * 3 - 1.5, y: -8 + down * 14, tilt: -2 };
  }

  if (ARCH_CHARS.has(lower)) {
    const x = -6 + p * 12;
    const y = -Math.abs(Math.sin(p * Math.PI * 2)) * 7 + 3;
    return { x, y, tilt: Math.cos(p * Math.PI * 2) * 7 };
  }

  if (lower === " " || lower === "\n" || !lower) {
    return { x: (p - 0.5) * 6, y: -Math.sin(p * Math.PI) * 4, tilt: 6 };
  }

  // Smooth cursive figure-loop fallback for general characters
  const wave = p * Math.PI * 2;
  return {
    x: Math.sin(wave) * 5.5,
    y: Math.cos(wave * 1.5) * 5.5,
    tilt: Math.sin(wave) * 6,
  };
}

/**
 * Interactive stroke-aware moving pen that visually traces letter motions
 * (circling round for "o", straight line + pause + dot for "i", etc.).
 */
export function NoteBloomStrokePen({
  inkColor,
  isWriting,
  activeChar = "",
}: NoteBloomStrokePenProps) {
  const [offset, setOffset] = useState<StrokeOffset>({ x: 0, y: 0, tilt: 0 });
  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);

  useEffect(() => {
    if (!isWriting) {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      setOffset({ x: 0, y: 0, tilt: 0 });
      return;
    }

    startTimeRef.current = performance.now();
    const durationMs = DOT_CHARS.has((activeChar || "").toLowerCase()) ? 165 : 135;

    const tick = (now: number) => {
      const elapsed = now - startTimeRef.current;
      const progress = (elapsed % durationMs) / durationMs;
      setOffset(computePenOffset(activeChar, progress));
      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [activeChar, isWriting]);

  return (
    <span
      className={`nb2-stroke-pen ${isWriting ? "writing" : ""}`}
      aria-hidden="true"
      style={{
        transform: `translate3d(${offset.x.toFixed(1)}px, ${offset.y.toFixed(1)}px, 0) rotate(${offset.tilt.toFixed(1)}deg)`,
      }}
    >
      <svg width="34" height="34" viewBox="0 0 48 48" fill="none">
        <g transform="rotate(-34 24 24)">
          <rect
            x="19"
            y="6"
            width="10"
            height="24"
            rx="4"
            fill="url(#nbStrokePenBarrel)"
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
            opacity="0.52"
          />
          <path
            d="M19 30 L29 30 L24 41 Z"
            fill="#FDE68A"
            stroke="#0F172A"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <circle
            cx="24"
            cy="40"
            r={offset.dotFlash ? "4.1" : "2.8"}
            fill={inkColor}
          />
        </g>
        <defs>
          <linearGradient
            id="nbStrokePenBarrel"
            x1="19"
            y1="6"
            x2="29"
            y2="30"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="var(--accent)" />
            <stop offset="1" stopColor="var(--accent-2)" />
          </linearGradient>
        </defs>
      </svg>
    </span>
  );
}
