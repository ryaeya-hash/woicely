/**
 * Ambient diagonal flowing wave lines sweeping across the Home Hub (/app) page.
 */
export function HomeWaveBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden opacity-45 dark:opacity-55"
      style={{
        maskImage:
          "radial-gradient(ellipse 95% 85% at 50% 50%, rgba(0,0,0,0.95) 35%, rgba(0,0,0,0.45) 75%, rgba(0,0,0,0) 100%)",
        WebkitMaskImage:
          "radial-gradient(ellipse 95% 85% at 50% 50%, rgba(0,0,0,0.95) 35%, rgba(0,0,0,0.45) 75%, rgba(0,0,0,0) 100%)",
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
        </defs>

        {/* Diagonal sweeping ribbons from bottom-left toward top-right */}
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
      </svg>
    </div>
  );
}
