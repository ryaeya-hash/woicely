import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { BrandLogo } from "../components/BrandLogo";
import { HomeWaveBackdrop } from "../components/HomeWaveBackdrop";
import { Orb, type OrbState } from "../components/Orb";
import { SettingsView } from "../components/SettingsView";
import { Sidebar, type ActiveNavTarget } from "../components/Sidebar";
import { ThemeToggle } from "../components/ThemeToggle";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import {
  fetchAgents,
  fetchHealth,
  getToken,
  type AgentSummary,
} from "../lib/auth";

type ConnectionState =
  | { kind: "loading" }
  | { kind: "connected"; message: string }
  | { kind: "error"; detail: string };

interface HubPageProps {
  section?: "hub" | "settings";
}

const ORB_STATES: OrbState[] = ["idle", "listening", "thinking"];

export function HubPage({ section = "hub" }: HubPageProps) {
  const { user, logout } = useAuth();
  const { setAgentTheme } = useTheme();
  const navigate = useNavigate();
  const { agentId } = useParams<{ agentId?: string }>();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [orbState, setOrbState] = useState<OrbState>("idle");
  const [connection, setConnection] = useState<ConnectionState>({
    kind: "loading",
  });
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [agentsError, setAgentsError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadHubData() {
      try {
        const health = await fetchHealth(controller.signal);
        setConnection({
          kind: "connected",
          message: health.message || "API connected",
        });
      } catch (err) {
        if (controller.signal.aborted) {
          return;
        }
        const detail =
          err instanceof Error ? err.message : "Unable to reach API";
        setConnection({ kind: "error", detail });
      }

      const token = getToken();
      if (!token) {
        logout();
        navigate("/login", { replace: true });
        return;
      }

      try {
        const list = await fetchAgents(token, controller.signal);
        setAgents(list);
        setAgentsError(null);
      } catch (err) {
        if (controller.signal.aborted) {
          return;
        }
        if (!getToken()) {
          logout();
          navigate("/login", { replace: true });
          return;
        }
        setAgentsError(
          err instanceof Error ? err.message : "Unable to load agents",
        );
      } finally {
        if (!controller.signal.aborted) {
          setAgentsLoading(false);
        }
      }
    }

    void loadHubData();
    return () => controller.abort();
  }, [logout, navigate]);

  const isSettings = section === "settings";

  const selectedAgent = useMemo(() => {
    if (isSettings || !agentId) {
      return null;
    }
    return agents.find((item) => item.id === agentId) ?? null;
  }, [agentId, agents, isSettings]);

  // Apply the selected agent's CSS variables or restore the hub brand gradient.
  useEffect(() => {
    setAgentTheme(selectedAgent);
    setOrbState("idle");
  }, [selectedAgent, setAgentTheme]);

  // Reset theme variables when leaving the authenticated shell.
  useEffect(() => {
    return () => setAgentTheme(null);
  }, [setAgentTheme]);

  function handleSelectHome() {
    navigate("/app");
  }

  function handleSelectAgent(id: string) {
    navigate(`/app/agents/${id}`);
  }

  function handleSelectSettings() {
    navigate("/app/settings");
  }

  function handleLogout() {
    setAgentTheme(null);
    logout();
    navigate("/login", { replace: true });
  }

  const activeTarget: ActiveNavTarget = isSettings
    ? "settings"
    : selectedAgent?.id ?? "home";

  const pageTitle = isSettings
    ? "Settings"
    : selectedAgent
      ? selectedAgent.name
      : "Home";

  const showDevConnectedPill =
    import.meta.env.DEV && connection.kind === "connected";

  return (
    <div className="theme-transition flex min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <Sidebar
        agents={agents}
        agentsLoading={agentsLoading}
        agentsError={agentsError}
        activeTarget={activeTarget}
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onSelectHome={handleSelectHome}
        onSelectAgent={handleSelectAgent}
        onSelectSettings={handleSelectSettings}
        onLogout={handleLogout}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="theme-transition sticky top-0 z-20 overflow-hidden border-b border-[var(--border)] bg-[var(--bg)]/85 backdrop-blur-md">
          {/* Flowing top accent line */}
          <div aria-hidden="true" className="h-1.5 w-full overflow-hidden">
            <div
              className="flow-gradient-track theme-transition h-full"
              style={{
                backgroundImage: selectedAgent
                  ? "linear-gradient(90deg, var(--accent) 0%, var(--accent-2) 25%, var(--accent) 50%, var(--accent-2) 75%, var(--accent) 100%)"
                  : "linear-gradient(90deg, var(--brand-1) 0%, var(--brand-2) 12.5%, var(--brand-3) 25%, var(--brand-2) 37.5%, var(--brand-1) 50%, var(--brand-2) 62.5%, var(--brand-3) 75%, var(--brand-2) 87.5%, var(--brand-1) 100%)",
              }}
            />
          </div>

          {/* Soft feathered glow below the top bar */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-1.5 h-10 overflow-hidden opacity-20 dark:opacity-30"
            style={{
              maskImage:
                "linear-gradient(180deg, rgba(0,0,0,1) 0%, rgba(0,0,0,0) 100%)",
              WebkitMaskImage:
                "linear-gradient(180deg, rgba(0,0,0,1) 0%, rgba(0,0,0,0) 100%)",
            }}
          >
            <div
              className="flow-gradient-track theme-transition h-full"
              style={{
                backgroundImage: selectedAgent
                  ? "linear-gradient(90deg, var(--accent) 0%, var(--accent-2) 25%, var(--accent) 50%, var(--accent-2) 75%, var(--accent) 100%)"
                  : "linear-gradient(90deg, var(--brand-1) 0%, var(--brand-2) 12.5%, var(--brand-3) 25%, var(--brand-2) 37.5%, var(--brand-1) 50%, var(--brand-2) 62.5%, var(--brand-3) 75%, var(--brand-2) 87.5%, var(--brand-1) 100%)",
              }}
            />
          </div>

          <div className="relative flex items-center justify-between px-4 py-3 md:px-8">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open navigation menu"
                className="theme-transition inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-2)] md:hidden"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  className="h-5 w-5"
                >
                  <path d="M4 7h16M4 12h16M4 17h16" />
                </svg>
              </button>

              <div className="md:hidden">
                <BrandLogo size="sm" />
              </div>

              <h1 className="font-display text-lg font-bold tracking-tight text-[var(--text)]">
                {pageTitle}
              </h1>
            </div>

            <div className="flex items-center gap-2.5">
              {connection.kind === "error" && (
                <span className="inline-flex items-center gap-2 rounded-full border border-rose-400/35 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-400">
                  <span className="h-2 w-2 rounded-full bg-rose-500" />
                  API unreachable
                </span>
              )}
              {showDevConnectedPill && (
                <span className="theme-transition hidden items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-muted)] sm:inline-flex">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  {connection.message}
                </span>
              )}
              <ThemeToggle compact />
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="relative flex w-full flex-1 flex-col overflow-hidden">
          {!isSettings && !selectedAgent && <HomeWaveBackdrop />}

          <div className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col px-5 py-10 md:px-10 md:py-12">
            {isSettings ? (
              <SettingsView user={user} onLogout={handleLogout} />
            ) : !selectedAgent ? (
              /* Home Hub (/app) */
              <div className="flex flex-1 flex-col justify-center">
                <section className="mx-auto flex w-full max-w-3xl flex-col items-center py-4 text-center">
                  <Orb variant="hub" state="idle" size="lg" className="mb-8" />

                  <h2 className="font-display max-w-2xl text-3xl font-extrabold tracking-tight text-[var(--text)] sm:text-4xl">
                    Hi {user?.name ?? "there"}, what would you like to do today?
                  </h2>
                  <p className="mt-3.5 max-w-lg text-base text-[var(--text-muted)]">
                    Choose an assistant, or just tap the mic and start talking.
                  </p>

                  {agentId && !agentsLoading && (
                    <p className="mt-5 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-300">
                      Assistant &ldquo;{agentId}&rdquo; was not found.
                    </p>
                  )}
                </section>

              <section className="mt-12">
                <div className="mb-5 flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--text-muted)]">
                    Your assistants
                  </h3>
                  {!agentsLoading && !agentsError && (
                    <span className="text-xs text-[var(--text-muted)]">
                      {agents.length} available
                    </span>
                  )}
                </div>

                {agentsLoading && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    {[0, 1, 2, 3].map((idx) => (
                      <div
                        key={idx}
                        className="h-32 animate-pulse rounded-3xl border border-[var(--border)] bg-[var(--surface)]"
                      />
                    ))}
                  </div>
                )}

                {agentsError && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-5 text-sm text-rose-400"
                  >
                    {agentsError}
                  </div>
                )}

                {!agentsLoading && !agentsError && agents.length === 0 && (
                  <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--text-muted)]">
                    No assistants available yet.
                  </div>
                )}

                {!agentsLoading && !agentsError && agents.length > 0 && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    {agents.map((agent, index) => (
                      <button
                        key={agent.id}
                        type="button"
                        onClick={() => handleSelectAgent(agent.id)}
                        className="stagger-item theme-transition group flex min-h-32 cursor-pointer items-start gap-4 rounded-3xl border p-6 text-left backdrop-blur-md hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                        style={{
                          animationDelay: `${index * 70}ms`,
                          borderColor: `color-mix(in srgb, ${agent.accent} 32%, var(--border))`,
                          background: `linear-gradient(145deg, color-mix(in srgb, ${agent.gradient[0]} 13%, var(--surface)), color-mix(in srgb, ${agent.gradient[1]} 7%, var(--surface)))`,
                          boxShadow: `0 12px 30px -20px ${agent.accent}`,
                        }}
                      >
                        <Orb
                          size="sm"
                          colors={agent.gradient}
                          orbBackground={agent.orb}
                          className="mt-0.5"
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="font-display truncate text-base font-bold text-[var(--text)]">
                              {agent.name}
                            </h4>
                            <span
                              aria-hidden="true"
                              className="h-2.5 w-2.5 shrink-0 rounded-full transition-transform duration-300 group-hover:scale-125"
                              style={{
                                background: `linear-gradient(135deg, ${agent.gradient[0]}, ${agent.gradient[1]})`,
                              }}
                            />
                          </div>

                          <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">
                            {agent.tagline}
                          </p>

                          <div className="mt-4 flex flex-wrap items-center gap-1.5">
                            {agent.languages.map((lang) => (
                              <span
                                key={lang}
                                className="rounded-full border px-2.5 py-0.5 text-xs font-medium uppercase"
                                style={{
                                  borderColor: `color-mix(in srgb, ${agent.accent} 28%, var(--border))`,
                                  color: "var(--text-muted)",
                                  backgroundColor: `color-mix(in srgb, ${agent.accent} 10%, transparent)`,
                                }}
                              >
                                {lang}
                              </span>
                            ))}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            </div>
          ) : (
            /* Selected Agent Screen (/app/agents/:id) */
            <div className="flex flex-1 flex-col justify-between gap-8">
              {/* Mesh-gradient header built from the agent's own manifest colours */}
              <section className="relative overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] px-6 py-10 text-center sm:px-10">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-75"
                  style={{
                    background: `
                      radial-gradient(circle at 20% 25%, color-mix(in srgb, ${selectedAgent.gradient[0]} 38%, transparent) 0%, transparent 55%),
                      radial-gradient(circle at 80% 30%, color-mix(in srgb, ${selectedAgent.gradient[1]} 34%, transparent) 0%, transparent 55%),
                      radial-gradient(circle at 50% 90%, color-mix(in srgb, ${selectedAgent.accent} 22%, transparent) 0%, transparent 60%)
                    `,
                  }}
                />

                <div className="relative z-10 flex flex-col items-center">
                  <Orb state={orbState} size="lg" className="mb-6" />

                  <h2 className="font-display text-3xl font-extrabold tracking-tight text-[var(--text)]">
                    {selectedAgent.name}
                  </h2>
                  <p className="mt-2 max-w-md text-base text-[var(--text-muted)]">
                    {selectedAgent.tagline}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    {selectedAgent.languages.map((lang) => (
                      <span
                        key={lang}
                        className="theme-transition rounded-full px-3 py-1 text-xs font-semibold uppercase"
                        style={{
                          color: "var(--accent)",
                          backgroundColor:
                            "color-mix(in srgb, var(--accent) 14%, transparent)",
                        }}
                      >
                        {lang}
                      </span>
                    ))}
                  </div>

                  {/* Visual preview toggle for orb animation states */}
                  <div
                    role="group"
                    aria-label="Preview orb animation state"
                    className="mt-6 inline-flex rounded-2xl border border-[var(--border)] bg-[var(--bg)]/70 p-1 backdrop-blur-md"
                  >
                    {ORB_STATES.map((state) => {
                      const isCurrent = orbState === state;
                      return (
                        <button
                          key={state}
                          type="button"
                          onClick={() => setOrbState(state)}
                          className="theme-transition min-h-9 cursor-pointer rounded-xl px-3.5 py-1.5 text-xs font-medium capitalize"
                          style={
                            isCurrent
                              ? {
                                  color: "#ffffff",
                                  background:
                                    "linear-gradient(135deg, var(--accent), var(--accent-2))",
                                }
                              : { color: "var(--text-muted)" }
                          }
                        >
                          {state}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* Chat Placeholder Area */}
              <section className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-between gap-6">
                <div
                  className="theme-transition flex flex-1 flex-col justify-between rounded-3xl border bg-[var(--surface)]/85 p-6 backdrop-blur-xl"
                  style={{
                    borderColor:
                      "color-mix(in srgb, var(--accent) 26%, var(--border))",
                  }}
                >
                  <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg)]/60 p-4 text-sm text-[var(--text-muted)]">
                    <span
                      className="font-semibold"
                      style={{ color: "var(--accent)" }}
                    >
                      {selectedAgent.name}
                    </span>{" "}
                    conversation view — real-time chat and voice streaming
                    connect in the next stage.
                  </div>

                  <div className="mt-5">
                    <input
                      type="text"
                      disabled
                      placeholder={`Message ${selectedAgent.name} (coming next)...`}
                      className="min-h-12 w-full rounded-2xl border border-[var(--border)] bg-[var(--bg)]/80 px-4 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] disabled:cursor-not-allowed disabled:opacity-65"
                    />
                  </div>
                </div>

                {/* Large round mic button at bottom centre with gentle pulse */}
                <div className="flex flex-col items-center pb-2">
                  <div className="relative inline-flex items-center justify-center">
                    <span
                      aria-hidden="true"
                      className="mic-pulse-ring pointer-events-none absolute inset-0 rounded-full"
                      style={{
                        background:
                          "linear-gradient(135deg, var(--accent), var(--accent-2))",
                      }}
                    />
                    <button
                      type="button"
                      aria-label={`Start speaking to ${selectedAgent.name} (coming soon)`}
                      title="Voice input arrives in Stage G"
                      className="theme-transition relative inline-flex h-16 w-16 cursor-pointer items-center justify-center rounded-full text-white shadow-lg hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
                      style={{
                        background:
                          "linear-gradient(135deg, var(--accent), var(--accent-2))",
                        boxShadow:
                          "0 14px 32px -10px color-mix(in srgb, var(--accent) 60%, transparent)",
                      }}
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="h-7 w-7"
                      >
                        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                        <path d="M12 19v3" />
                      </svg>
                    </button>
                  </div>
                </div>
              </section>
            </div>
          )}
          </div>
        </main>
      </div>
    </div>
  );
}
