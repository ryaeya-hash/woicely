import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { BrandLogo } from "../components/BrandLogo";
import { Orb, type OrbState } from "../components/Orb";
import { Sidebar } from "../components/Sidebar";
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

const ORB_STATES: OrbState[] = ["idle", "listening", "thinking"];

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function HubPage() {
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

  const selectedAgent = useMemo(() => {
    if (!agentId) {
      return null;
    }
    return agents.find((item) => item.id === agentId) ?? null;
  }, [agentId, agents]);

  // Apply the selected agent's CSS variables or restore the neutral theme on home.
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

  function handleLogout() {
    setAgentTheme(null);
    logout();
    navigate("/login", { replace: true });
  }

  const firstName = user?.name.split(/\s+/)[0] || "there";

  return (
    <div className="theme-transition flex min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <Sidebar
        agents={agents}
        agentsLoading={agentsLoading}
        agentsError={agentsError}
        selectedAgentId={selectedAgent?.id ?? null}
        user={user}
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onSelectHome={handleSelectHome}
        onSelectAgent={handleSelectAgent}
        onLogout={handleLogout}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar (flowing brand gradient on Home Hub, flowing agent gradient when an agent is active) */}
        <header className="theme-transition sticky top-0 z-20 overflow-hidden border-b border-[var(--border)] bg-[var(--bg)]/85 backdrop-blur-md">
          {/* Crisp flowing top bar */}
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
                <BrandLogo size="sm" showTitle />
              </div>

              {selectedAgent ? (
                <div className="hidden items-center gap-2.5 md:flex">
                  <button
                    type="button"
                    onClick={handleSelectHome}
                    className="theme-transition cursor-pointer rounded-xl px-2.5 py-1.5 text-sm font-medium text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                  >
                    Home
                  </button>
                  <span className="text-[var(--text-muted)]">/</span>
                  <span
                    className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold"
                    style={{
                      color: "var(--accent)",
                      backgroundColor:
                        "color-mix(in srgb, var(--accent) 12%, transparent)",
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: "var(--accent)" }}
                    />
                    {selectedAgent.name}
                  </span>
                </div>
              ) : (
                <span className="hidden items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-xs font-semibold tracking-wide text-[var(--text)] md:inline-flex">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full"
                    style={{
                      background:
                        "linear-gradient(135deg, var(--brand-1), var(--brand-3))",
                    }}
                  />
                  Hub
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              {connection.kind === "connected" && (
                <span className="theme-transition hidden items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-muted)] sm:inline-flex">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  {connection.message}
                </span>
              )}
              {connection.kind === "error" && (
                <span className="inline-flex items-center gap-2 rounded-full border border-rose-300/60 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                  <span className="h-2 w-2 rounded-full bg-rose-500" />
                  API offline
                </span>
              )}
              <ThemeToggle compact />
            </div>
          </div>
        </header>

        {/* Main workspace */}
        <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-5 py-10 md:px-10 md:py-14">
          {!selectedAgent ? (
            /* Neutral Home Screen */
            <div className="flex flex-1 flex-col justify-center">
              <section className="mx-auto flex max-w-xl flex-col items-center text-center">
                <Orb variant="hub" state="idle" size="lg" className="mb-8" />

                <h1 className="text-3xl font-semibold tracking-tight text-[var(--text)] sm:text-4xl">
                  {getTimeGreeting()}, {firstName}
                </h1>
                <p className="mt-3 max-w-md text-base text-[var(--text-muted)]">
                  Choose an assistant below to start speaking or switch into its
                  workspace.
                </p>

                {agentId && !agentsLoading && (
                  <p className="mt-4 rounded-xl border border-amber-300/60 bg-amber-500/10 px-4 py-2 text-sm text-amber-700 dark:text-amber-300">
                    Agent &ldquo;{agentId}&rdquo; was not found. Showing all
                    available assistants.
                  </p>
                )}
              </section>

              <section className="mt-12">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Available Assistants
                  </h2>
                  {!agentsLoading && !agentsError && (
                    <span className="text-xs text-[var(--text-muted)]">
                      {agents.length} ready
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
                    className="rounded-2xl border border-rose-300/60 bg-rose-500/10 p-5 text-sm text-rose-600 dark:text-rose-400"
                  >
                    {agentsError}
                  </div>
                )}

                {!agentsLoading && !agentsError && agents.length === 0 && (
                  <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--text-muted)]">
                    No agents registered yet.
                  </div>
                )}

                {!agentsLoading && !agentsError && agents.length > 0 && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    {agents.map((agent) => (
                      <button
                        key={agent.id}
                        type="button"
                        onClick={() => handleSelectAgent(agent.id)}
                        className="theme-transition group flex min-h-32 cursor-pointer items-start gap-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 text-left shadow-sm hover:-translate-y-0.5 hover:shadow-md"
                      >
                        <Orb
                          size="sm"
                          colors={agent.gradient}
                          orbBackground={agent.orb}
                          className="mt-0.5"
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="truncate text-base font-semibold text-[var(--text)]">
                              {agent.name}
                            </h3>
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
                                className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-0.5 text-xs font-medium uppercase text-[var(--text-muted)]"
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
            /* Selected Agent Screen (Re-themed via CSS variables --accent & --accent-2) */
            <div className="flex flex-1 flex-col justify-between gap-8">
              <div className="flex items-center justify-between md:hidden">
                <button
                  type="button"
                  onClick={handleSelectHome}
                  className="theme-transition inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-2)]"
                >
                  ← Home
                </button>
              </div>

              {/* Agent Hero + Orb */}
              <section className="flex flex-col items-center pt-4 text-center">
                <Orb state={orbState} size="lg" className="mb-7" />

                <h1 className="text-3xl font-semibold tracking-tight text-[var(--text)]">
                  {selectedAgent.name}
                </h1>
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
                          "color-mix(in srgb, var(--accent) 12%, transparent)",
                      }}
                    >
                      {lang}
                    </span>
                  ))}
                </div>

                {/* Orb animation state preview controls */}
                <div
                  role="group"
                  aria-label="Preview orb animation state"
                  className="mt-6 inline-flex rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-xs"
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
              </section>

              {/* Chat Placeholder Area (Stage E connects real Gemini chat) */}
              <section className="mx-auto w-full max-w-2xl">
                <div
                  className="theme-transition rounded-3xl border bg-[var(--surface)] p-6 shadow-sm"
                  style={{
                    borderColor:
                      "color-mix(in srgb, var(--accent) 28%, var(--border))",
                  }}
                >
                  <div className="mb-5 rounded-2xl bg-[var(--surface-2)] p-4 text-sm text-[var(--text-muted)]">
                    <span
                      className="font-semibold"
                      style={{ color: "var(--accent)" }}
                    >
                      {selectedAgent.name}
                    </span>{" "}
                    is ready. Live Gemini chat and voice conversations arrive in
                    the next stage.
                  </div>

                  <div className="flex items-center gap-3">
                    <input
                      type="text"
                      disabled
                      placeholder={`Message ${selectedAgent.name} (coming in Stage E)...`}
                      className="min-h-12 flex-1 rounded-2xl border border-[var(--border)] bg-[var(--bg)] px-4 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] disabled:cursor-not-allowed disabled:opacity-70"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setOrbState((prev) =>
                          prev === "listening" ? "idle" : "listening",
                        )
                      }
                      aria-label="Toggle listening preview"
                      title="Preview mic listening animation"
                      className="theme-transition inline-flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-2xl text-white shadow-sm hover:opacity-95"
                      style={{
                        background:
                          "linear-gradient(135deg, var(--accent), var(--accent-2))",
                      }}
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        className="h-5 w-5"
                      >
                        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                        <path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3" />
                      </svg>
                    </button>
                  </div>
                </div>
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
