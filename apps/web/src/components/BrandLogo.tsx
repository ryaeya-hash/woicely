interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  showTitle?: boolean;
  subtitle?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoProps["size"]>, string> = {
  sm: "h-9 w-9 rounded-xl",
  md: "h-11 w-11 rounded-2xl",
  lg: "h-14 w-14 rounded-2xl",
};

/**
 * Renders the white Woicely waveform logo inside its indigo-to-mint rounded square.
 */
export function BrandLogo({
  size = "md",
  showTitle = false,
  subtitle,
}: BrandLogoProps) {
  return (
    <div className="inline-flex items-center gap-3">
      <div
        className={`shrink-0 overflow-hidden shadow-sm ring-1 ring-black/5 dark:ring-white/10 ${SIZE_CLASSES[size]}`}
        style={{
          background: "linear-gradient(180deg, var(--hub-from), var(--hub-to))",
        }}
      >
        <img
          src="/logo.jpeg"
          alt="Woicely logo"
          className="h-full w-full object-cover"
        />
      </div>

      {showTitle && (
        <div className="min-w-0 text-left">
          <span className="block text-base font-semibold tracking-tight text-[var(--text)]">
            Woicely
          </span>
          {subtitle && (
            <span className="block truncate text-xs text-[var(--text-muted)]">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
