import { useEffect } from "react";
import { useAgentChatContext } from "../context/AgentChatContext";
import type { AgentSummary } from "../lib/auth";
import { BrandLogo } from "./BrandLogo";
import { Orb } from "./Orb";

export type ActiveNavTarget = "home" | "settings" | string;

interface SidebarProps {
  agents: AgentSummary[];
  agentsLoading: boolean;
  agentsError: string | null;
  activeTarget: ActiveNavTarget;
  isOpen: boolean;
  isCollapsed?: boolean;
  onClose: () => void;
  onToggleCollapse?: () => void;
  onSelectHome: () => void;
  onSelectAgent: (agentId: string) => void;
  onSelectSettings: () => void;
  onLogout: () => void;
}

/**
 * Responsive navigation sidebar: collapsible on desktop, slide-out drawer on mobile.
 */
export function Sidebar({
  agents,
  agentsLoading,
  agentsError,
  activeTarget,
  isOpen,
  isCollapsed = false,
  onClose,
  onToggleCollapse,
  onSelectHome,
  onSelectAgent,
  onSelectSettings,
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

  const { getSession } = useAgentChatContext();
  const echoSession = getSession("echo");
  const isHomeActive = activeTarget === "home";
  const isSettingsActive = activeTarget === "settings";

  return (
    <>
      {/* Mobile drawer backdrop */}
      {isOpen && (
        <div
          aria-hidden="true"
          onClick={onClose}
          className="fixed inset-0 z-30 bg-black/55 backdrop-blur-[2px] md:hidden"
        />
      )}

      <aside
        aria-label="Workspace navigation"
        className={`theme-transition fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-[var(--border)] bg-[var(--surface)] transition-transform duration-300 ease-out lg:w-80 ${
          isCollapsed ? "md:hidden" : "md:sticky md:top-0 md:h-screen md:translate-x-0"
        } ${isOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        {/* Sidebar Header */}
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
          <button
            type="button"
            onClick={() => {
              onSelectHome();
              onClose();
            }}
            className="cursor-pointer rounded-xl text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            <BrandLogo size="sm" showTitle />
          </button>

          <div className="flex items-center gap-1.5">
            {onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                title="Hide dashboard sidebar"
                aria-label="Hide dashboard sidebar"
                className="hidden h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] md:inline-flex"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  className="h-4 w-4"
                >
                  <rect x="3" y="4" width="18" height="16" rx="2" />
                  <path d="M9 4v16" />
                  <path d="m15 10-2 2 2 2" />
                </svg>
              </button>
            )}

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
        </div>

        {/* Navigation Links */}
        <div className="flex-1 overflow-y-auto px-3.5 py-5">
          <button
            type="button"
            onClick={() => {
              onSelectHome();
              onClose();
            }}
            className={`theme-transition mb-6 flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-2xl px-4 py-3 text-left text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
              isHomeActive
                ? "text-white shadow-sm"
                : "text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
            }`}
            style={
              isHomeActive
                ? {
                    background:
                      "linear-gradient(135deg, var(--brand-1) 0%, var(--brand-2) 55%, var(--brand-3) 100%)",
                    boxShadow: "0 8px 24px -10px rgba(98, 48, 224, 0.55)",
                  }
                : undefined
            }
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.85"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4 shrink-0"
            >
              <path d="M3 10.5 12 3l9 7.5" />
              <path d="M5 9.5V20h14V9.5" />
            </svg>
            <span className="flex-1">Home</span>
            {!isHomeActive && echoSession.isStreaming && (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--text)]">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--brand-3)]"
                />
                Thinking
              </span>
            )}
            {!isHomeActive && !echoSession.isStreaming && echoSession.hasUnreadReply && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-3)]/20 px-2 py-0.5 text-[10px] font-semibold text-[var(--brand-3)]">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[var(--brand-3)]"
                />
                Ready
              </span>
            )}
          </button>

          <div className="mb-2.5 flex items-center justify-between px-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--text-muted)]">
              Assistants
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
            <p className="rounded-2xl border border-rose-400/30 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-400">
              {agentsError}
            </p>
          )}

          {!agentsLoading && !agentsError && (
            <ul className="space-y-1.5">
              {agents.map((agent, index) => {
                const active = activeTarget === agent.id;
                const agentSession = getSession(agent.id);
                return (
                  <li
                    key={agent.id}
                    className="stagger-item"
                    style={{ animationDelay: `${index * 55}ms` }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectAgent(agent.id);
                        onClose();
                      }}
                      className={`theme-transition flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                        active
                          ? "text-white"
                          : "text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                      }`}
                      style={
                        active
                          ? {
                              background: `linear-gradient(135deg, color-mix(in srgb, ${agent.gradient[0]} 26%, transparent), color-mix(in srgb, ${agent.gradient[1]} 16%, transparent))`,
                              boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${agent.accent} 55%, transparent), 0 8px 22px -12px ${agent.accent}`,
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
                      {!active && agentSession.isStreaming && (
                        <span
                          className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                          style={{
                            color: agent.accent,
                            backgroundColor: `color-mix(in srgb, ${agent.accent} 16%, transparent)`,
                          }}
                        >
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 animate-pulse rounded-full"
                            style={{ backgroundColor: agent.accent }}
                          />
                          Working
                        </span>
                      )}
                      {!active &&
                        !agentSession.isStreaming &&
                        agentSession.hasUnreadReply && (
                          <span
                            className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                            style={{
                              color: agent.accent,
                              backgroundColor: `color-mix(in srgb, ${agent.accent} 22%, transparent)`,
                            }}
                          >
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: agent.accent }}
                            />
                            Ready
                          </span>
                        )}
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

        {/* Sidebar Footer: Settings + Log out */}
        <div className="space-y-1.5 border-t border-[var(--border)] p-3.5">
          <button
            type="button"
            onClick={() => {
              onSelectSettings();
              onClose();
            }}
            className={`theme-transition flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
              isSettingsActive
                ? "text-white"
                : "text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
            }`}
            style={
              isSettingsActive
                ? {
                    background:
                      "linear-gradient(135deg, var(--brand-1) 0%, var(--brand-2) 55%, var(--brand-3) 100%)",
                    boxShadow: "0 8px 24px -10px rgba(98, 48, 224, 0.55)",
                  }
                : undefined
            }
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4 shrink-0"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
            </svg>
            <span>Settings</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="theme-transition flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left text-sm font-medium text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4 shrink-0"
            >
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <path d="m16 17 5-5-5-5" />
              <path d="M21 12H9" />
            </svg>
            <span>Log out</span>
          </button>
        </div>
      </aside>
    </>
  );
}
