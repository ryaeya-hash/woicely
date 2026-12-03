interface HomeWaveBackdropProps {
  /** Selects a distinct ambient pattern per workspace ("home", "notes", "translator", "vyapar", etc.). */
  variant?: string;
}

/**
 * Ambient animated wave and geometric line patterns sweeping across the
 * Home Hub and specialized assistant workspaces in their active theme colors.
 */
export function HomeWaveBackdrop({ variant = "home" }: HomeWaveBackdropProps) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden ${
        variant === "translator" ? "opacity-75 dark:opacity-85" : "opacity-45 dark:opacity-55"
      }`}
      style={{
        maskImage:
          "radial-gradient(ellipse 98% 92% at 50% 50%, rgba(0,0,0,1) 42%, rgba(0,0,0,0.6) 80%, rgba(0,0,0,0.08) 100%)",
        WebkitMaskImage:
          "radial-gradient(ellipse 98% 92% at 50% 50%, rgba(0,0,0,1) 42%, rgba(0,0,0,0.6) 80%, rgba(0,0,0,0.08) 100%)",
      }}
    >
      <svg
        viewBox="0 0 1440 900"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="none"
        className="h-full w-full"
      >
        <defs>
          <linearGradient id="hub-wave-grad-1" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#6230E0" stopOpacity="0.08" />
            <stop offset="35%" stopColor="#6230E0" stopOpacity="0.65" />
            <stop offset="70%" stopColor="#4886D8" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#36D69E" stopOpacity="0.1" />
          </linearGradient>
          <linearGradient id="hub-wave-grad-2" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#36D69E" stopOpacity="0.06" />
            <stop offset="42%" stopColor="#4886D8" stopOpacity="0.55" />
            <stop offset="75%" stopColor="#36D69E" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#6230E0" stopOpacity="0.08" />
          </linearGradient>
          <linearGradient id="hub-wave-grad-3" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#6230E0" stopOpacity="0" />
            <stop offset="50%" stopColor="#A78BFA" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#36D69E" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="agent-wave-grad-1" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.1" />
            <stop offset="45%" stopColor="var(--accent)" stopOpacity="0.7" />
            <stop offset="100%" stopColor="var(--accent-2)" stopOpacity="0.15" />
          </linearGradient>
          <linearGradient id="agent-wave-grad-2" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="var(--accent-2)" stopOpacity="0.12" />
            <stop offset="55%" stopColor="var(--accent-2)" stopOpacity="0.68" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.08" />
          </linearGradient>
        </defs>

        {variant === "home" ? (
          /* Home Hub: Diagonal sweeping ribbons */
          <>
            <path
              d="M-140 820 C 260 660, 520 560, 860 360 C 1120 205, 1300 120, 1580 -40"
              stroke="url(#hub-wave-grad-1)"
              strokeWidth="2.2"
              strokeLinecap="round"
              className="wave-ribbon-1"
            />
            <path
              d="M-120 900 C 240 720, 560 640, 910 420 C 1170 255, 1350 180, 1600 40"
              stroke="url(#hub-wave-grad-2)"
              strokeWidth="2"
              strokeLinecap="round"
              className="wave-ribbon-2"
            />
            <path
              d="M-160 720 C 190 580, 480 470, 810 270 C 1070 115, 1260 40, 1540 -100"
              stroke="url(#hub-wave-grad-3)"
              strokeWidth="1.6"
              strokeLinecap="round"
              className="wave-ribbon-3"
            />
            <path
              d="M-80 960 C 310 780, 620 710, 980 480 C 1220 325, 1390 250, 1620 120"
              stroke="url(#hub-wave-grad-1)"
              strokeWidth="1.5"
              strokeLinecap="round"
              opacity="0.7"
              className="wave-ribbon-4"
            />
          </>
        ) : variant === "notes" ? (
          /* Voice Notes: Sculpted flowing contour arcs */
          <>
            <path
              d="M-120 180 Q 320 60, 720 200 T 1560 160"
              stroke="url(#agent-wave-grad-1)"
              strokeWidth="2.1"
              strokeLinecap="round"
              className="wave-ribbon-1"
            />
            <path
              d="M-120 340 Q 380 220, 760 360 T 1560 320"
              stroke="url(#agent-wave-grad-2)"
              strokeWidth="1.8"
              strokeLinecap="round"
              className="wave-ribbon-2"
            />
            <path
              d="M-120 520 Q 340 650, 760 490 T 1560 540"
              stroke="url(#agent-wave-grad-1)"
              strokeWidth="1.9"
              strokeLinecap="round"
              className="wave-ribbon-3"
            />
            <path
              d="M-120 720 Q 420 820, 840 690 T 1560 760"
              stroke="url(#agent-wave-grad-2)"
              strokeWidth="1.6"
              strokeLinecap="round"
              className="wave-ribbon-4"
            />
          </>
        ) : variant === "translator" ? (
          /* Voice Translator: Dual interwoven harmonic frequency bridges & sweeping theme lines */
          <>
            <path
              d="M-120 130 C 240 20, 560 250, 920 110 C 1180 10, 1360 150, 1580 70"
              stroke="url(#agent-wave-grad-1)"
              strokeWidth="2.4"
              strokeLinecap="round"
              className="wave-ribbon-1"
            />
            <path
              d="M-100 450 C 180 180, 420 720, 720 450 C 1020 180, 1260 720, 1540 450"
              stroke="url(#agent-wave-grad-1)"
              strokeWidth="2.8"
              strokeLinecap="round"
              className="wave-ribbon-1"
            />
            <path
              d="M-100 450 C 180 720, 420 180, 720 450 C 1020 720, 1260 180, 1540 450"
              stroke="url(#agent-wave-grad-2)"
              strokeWidth="2.8"
              strokeLinecap="round"
              className="wave-ribbon-2"
            />
            <path
              d="M-100 260 C 260 110, 520 410, 820 240 C 1100 80, 1300 320, 1540 200"
              stroke="url(#agent-wave-grad-1)"
              strokeWidth="2"
              strokeLinecap="round"
              opacity="0.85"
              className="wave-ribbon-3"
            />
            <path
              d="M-100 660 C 260 800, 520 500, 820 670 C 1100 830, 1300 580, 1540 710"
              stroke="url(#agent-wave-grad-2)"
              strokeWidth="2"
              strokeLinecap="round"
              opacity="0.85"
              className="wave-ribbon-4"
            />
            <path
              d="M-120 820 C 280 700, 620 860, 980 740 C 1240 650, 1400 790, 1580 710"
              stroke="url(#agent-wave-grad-2)"
              strokeWidth="2.2"
              strokeLinecap="round"
              className="wave-ribbon-2"
            />
          </>
        ) : variant === "vyapar" ? (
          /* VyaparVoice: Clean ascending diagonal curves & architectural arcs */
          <>
            <path
              d="M-100 840 L 1540 60"
              stroke="url(#agent-wave-grad-1)"
              strokeWidth="1.6"
              strokeDasharray="10 12"
              className="wave-ribbon-1"
            />
            <path
              d="M-120 740 C 320 690, 620 490, 960 320 C 1180 210, 1360 110, 1560 10"
              stroke="url(#agent-wave-grad-1)"
              strokeWidth="2.3"
              strokeLinecap="round"
              className="wave-ribbon-2"
            />
            <path
              d="M-80 920 C 360 820, 720 640, 1080 420 C 1280 295, 1420 200, 1580 120"
              stroke="url(#agent-wave-grad-2)"
              strokeWidth="2.1"
              strokeLinecap="round"
              className="wave-ribbon-3"
            />
            <circle
              cx="1160"
              cy="240"
              r="210"
              stroke="url(#agent-wave-grad-2)"
              strokeWidth="1.5"
              opacity="0.45"
              className="wave-ribbon-4"
            />
            <circle
              cx="260"
              cy="700"
              r="260"
              stroke="url(#agent-wave-grad-1)"
              strokeWidth="1.4"
              opacity="0.4"
              className="wave-ribbon-2"
            />
          </>
        ) : variant === "notebloom" ? (
          /* NoteBloom: flowing notebook ink ribbons & warm amber arcs */
          <>
            <path
              d="M-120 220 C 220 90, 560 320, 880 180 C 1140 65, 1340 160, 1560 90"
              stroke="url(#agent-wave-grad-1)"
              strokeWidth="2.2"
              strokeLinecap="round"
              className="wave-ribbon-1"
            />
            <path
              d="M-120 470 C 260 610, 580 330, 920 490 C 1200 620, 1360 440, 1560 520"
              stroke="url(#agent-wave-grad-2)"
              strokeWidth="2.1"
              strokeLinecap="round"
              className="wave-ribbon-2"
            />
            <path
              d="M-100 720 C 280 820, 620 620, 980 740 C 1240 830, 1380 680, 1560 720"
              stroke="url(#agent-wave-grad-1)"
              strokeWidth="1.7"
              strokeLinecap="round"
              className="wave-ribbon-3"
            />
          </>
        ) : (
          /* Generic specialized agent: gentle orbital waves in active theme */
          <>
            <circle
              cx="720"
              cy="450"
              r="290"
              stroke="url(#agent-wave-grad-1)"
              strokeWidth="1.8"
              opacity="0.55"
              className="wave-ribbon-1"
            />
            <circle
              cx="720"
              cy="450"
              r="430"
              stroke="url(#agent-wave-grad-2)"
              strokeWidth="1.5"
              opacity="0.45"
              className="wave-ribbon-2"
            />
            <path
              d="M-120 580 C 280 440, 560 540, 880 360 C 1140 215, 1340 260, 1560 140"
              stroke="url(#agent-wave-grad-1)"
              strokeWidth="2"
              strokeLinecap="round"
              className="wave-ribbon-3"
            />
          </>
        )}
      </svg>
    </div>
  );
}
