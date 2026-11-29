import type { AuthUser } from "../lib/auth";
import { ThemeToggle } from "./ThemeToggle";

interface SettingsViewProps {
  user: AuthUser | null;
  onLogout: () => void;
}

/**
 * Simple account & appearance settings card rendered at /app/settings.
 */
export function SettingsView({ user, onLogout }: SettingsViewProps) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center py-6">
      <section className="stagger-item theme-transition rounded-3xl border border-[var(--border)] bg-[var(--surface)]/85 p-7 shadow-lg backdrop-blur-xl sm:p-9">
        <div className="mb-8">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--text-muted)]">
            Account
          </p>
          <h2 className="font-display mt-2 text-2xl font-extrabold tracking-tight text-[var(--text)]">
            Profile &amp; Preferences
          </h2>
        </div>

        {/* Profile */}
        <div className="mb-6 rounded-2xl border border-[var(--border)] bg-[var(--bg)]/60 p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--text-muted)]">
            Profile
          </p>
          <div className="mt-3 space-y-2">
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm text-[var(--text-muted)]">Name</span>
              <span className="text-sm font-medium text-[var(--text)]">
                {user?.name ?? "—"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm text-[var(--text-muted)]">Email</span>
              <span className="truncate text-sm font-medium text-[var(--text)]">
                {user?.email ?? "—"}
              </span>
            </div>
          </div>
        </div>

        {/* Appearance */}
        <div className="mb-8 flex items-center justify-between gap-4 rounded-2xl border border-[var(--border)] bg-[var(--bg)]/60 p-5">
          <div>
            <p className="text-sm font-semibold text-[var(--text)]">
              Appearance
            </p>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Switch between dark and light mode.
            </p>
          </div>
          <ThemeToggle />
        </div>

        {/* Log out */}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onLogout}
            className="theme-transition inline-flex min-h-11 cursor-pointer items-center justify-center rounded-2xl px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            style={{
              background:
                "linear-gradient(135deg, var(--brand-1) 0%, var(--brand-2) 55%, var(--brand-3) 100%)",
            }}
          >
            Log out
          </button>
        </div>
      </section>
    </div>
  );
}
