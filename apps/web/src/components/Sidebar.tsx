import { useEffect } from "react";
import type { AgentSummary, AuthUser } from "../lib/auth";
import { BrandLogo } from "./BrandLogo";
import { Orb } from "./Orb";
import { ThemeToggle } from "./ThemeToggle";

interface SidebarProps {
  agents: AgentSummary[];
  agentsLoading: boolean;
  agentsError: string | null;
  selectedAgentId: string | null;
  user: AuthUser | null;
  isOpen: boolean;
  onClose: () => void;
  onSelectHome: () => void;
  onSelectAgent: (agentId: string) => void;
  onLogout: () => void;
}

/**
 * Responsive navigation sidebar: fixed on desktop, slide-out drawer on mobile.
 */
export function Sidebar({
  agents,
  agentsLoading,
  agentsError,
  selectedAgentId,
  user,
  isOpen,
  onClose,
  onSelectHome,
  onSelectAgent,
  onLogout,
}: SidebarProps) {
  useEffect(() => {
    if (!isOpen) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  return (
    <>
      {/* Mobile drawer backdrop */}
      {isOpen && (
        <div
          aria-hidden="true"
          onClick={onClose}
          className="fixed inset-0 z-30 bg-black/40 backdrop-blur-[2px] md:hidden"
        />
      )}

      <aside
        aria-label="Agent navigation"
        className={`theme-transition fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-[var(--border)] bg-[var(--surface)] transition-transform duration-300 ease-out md:sticky md:top-0 md:h-screen md:translate-x-0 ${
          isOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Sidebar Header */}
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
          <button
            type="button"
            onClick={() => {
              onSelectHome();
              onClose();
            }}
            className="cursor-pointer rounded-xl text-left focus:outline-none"
          >
            <BrandLogo size="sm" showTitle subtitle="Voice Hub" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] md:hidden"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-5 w-5"
            >
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Navigation Links */}
        <div className="flex-1 overflow-y-auto px-3 py-4">
          <button
            type="button"
            onClick={() => {
              onSelectHome();
              onClose();
            }}
            className={`theme-transition mb-5 flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left text-sm font-medium ${
              selectedAgentId === null
                ? "bg-[var(--surface-2)] text-[var(--text)] ring-1 ring-[var(--border)]"
                : "text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
            }`}
          >
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{
                background:
                  selectedAgentId === null
                    ? "linear-gradient(135deg, var(--hub-from), var(--hub-to))"
                    : "var(--text-muted)",
              }}
            />
            <span>Home Hub</span>
          </button>

          <div className="mb-2 flex items-center justify-between px-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Agents
            </span>
            {!agentsLoading && !agentsError && (
              <span className="text-xs text-[var(--text-muted)]">
                {agents.length}
              </span>
            )}
          </div>

          {agentsLoading && (
            <div className="space-y-2 px-1">
              {[0, 1, 2].map((item) => (
                <div
                  key={item}
                  className="h-12 animate-pulse rounded-2xl bg-[var(--surface-2)]"
                />
              ))}
            </div>
          )}

          {agentsError && (
            <p className="rounded-xl border border-rose-300/60 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
              {agentsError}
            </p>
          )}

          {!agentsLoading && !agentsError && (
            <ul className="space-y-1.5">
              {agents.map((agent) => {
                const active = selectedAgentId === agent.id;
                return (
                  <li key={agent.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectAgent(agent.id);
                        onClose();
                      }}
                      className={`theme-transition flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left ${
                        active
                          ? "bg-[var(--surface-2)] text-[var(--text)]"
                          : "text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                      }`}
                      style={
                        active
                          ? {
                              boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${agent.accent} 45%, transparent)`,
                            }
                          : undefined
                      }
                    >
                      <Orb
                        size="sm"
                        colors={agent.gradient}
                        orbBackground={agent.orb}
                        className="!h-8 !w-8"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-[var(--text)]">
                          {agent.name}
                        </p>
                        <p className="truncate text-xs text-[var(--text-muted)]">
                          {agent.tagline}
                        </p>
                      </div>
                      {active && (
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: agent.accent }}
                        />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Sidebar Footer */}
        <div className="border-t border-[var(--border)] p-4">
          {user && (
            <div className="mb-3 rounded-2xl bg-[var(--surface-2)] px-3.5 py-2.5">
              <p className="truncate text-sm font-medium text-[var(--text)]">
                {user.name}
              </p>
              <p className="truncate text-xs text-[var(--text-muted)]">
                {user.email}
              </p>
            </div>
          )}

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <button
              type="button"
              onClick={onLogout}
              className="theme-transition min-h-10 flex-1 cursor-pointer rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-2)]"
            >
              Log out
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
