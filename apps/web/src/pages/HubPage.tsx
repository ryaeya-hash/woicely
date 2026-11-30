import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AgentChatView } from "../components/AgentChatView";
import { BrandLogo } from "../components/BrandLogo";
import { HomeHubView } from "../components/HomeHubView";
import { HomeWaveBackdrop } from "../components/HomeWaveBackdrop";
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
import { getLocalTimeContext } from "../lib/timeGreeting";

type ConnectionState =
  | { kind: "loading" }
  | { kind: "connected"; message: string }
  | { kind: "error"; detail: string };

interface HubPageProps {
  section?: "hub" | "settings";
}

export function HubPage({ section = "hub" }: HubPageProps) {
  const { user, logout } = useAuth();
  const { setAgentTheme } = useTheme();
  const navigate = useNavigate();
  const { agentId } = useParams<{ agentId?: string }>();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [connection, setConnection] = useState<ConnectionState>({
    kind: "loading",
  });
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [agentsError, setAgentsError] = useState<string | null>(null);
  const [timeCtx, setTimeCtx] = useState(() => getLocalTimeContext());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTimeCtx(getLocalTimeContext());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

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

  // Redirect /app/agents/echo to Home (/app) since Echo lives on Home only.
  useEffect(() => {
    if (!isSettings && agentId === "echo") {
      navigate("/app", { replace: true });
    }
  }, [agentId, isSettings, navigate]);

  const echoAgent = useMemo(
    () => agents.find((item) => item.id === "echo") ?? null,
    [agents],
  );

  const specializedAgents = useMemo(
    () => agents.filter((item) => item.id !== "echo"),
    [agents],
  );

  const selectedAgent = useMemo(() => {
    if (isSettings || !agentId || agentId === "echo") {
      return null;
    }
    return specializedAgents.find((item) => item.id === agentId) ?? null;
  }, [agentId, isSettings, specializedAgents]);

  // Apply the selected agent's CSS variables or restore the hub brand gradient.
  useEffect(() => {
    setAgentTheme(selectedAgent);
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
        agents={specializedAgents}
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

          <div className="relative flex items-center justify-between px-5 py-4 md:px-10">
            <div className="flex items-center gap-3.5">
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

              <h1 className="font-display text-xl font-bold tracking-tight text-[var(--text)] sm:text-2xl">
                {pageTitle}
              </h1>
            </div>

            <div className="flex items-center gap-2.5 sm:gap-3">
              <span
                title={`Detected browser timezone: ${timeCtx.timeZone}`}
                className="theme-transition hidden items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-muted)] md:inline-flex"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                <span>{timeCtx.timeZone}</span>
                <span aria-hidden="true">·</span>
                <span className="text-[var(--text)]">{timeCtx.formattedTime}</span>
                {timeCtx.shortZone && <span>({timeCtx.shortZone})</span>}
              </span>
              {connection.kind === "error" && (
                <span className="inline-flex items-center gap-2 rounded-full border border-rose-400/35 bg-rose-500/10 px-3.5 py-1.5 text-xs font-medium text-rose-400">
                  <span className="h-2 w-2 rounded-full bg-rose-500" />
                  API unreachable
                </span>
              )}
              {showDevConnectedPill && (
                <span className="theme-transition hidden items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-muted)] sm:inline-flex">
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

          <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 py-10 md:px-12 md:py-14">
            {isSettings ? (
              <SettingsView user={user} onLogout={handleLogout} />
            ) : !selectedAgent ? (
              <HomeHubView
                userName={user?.name}
                echoAgent={echoAgent}
                specializedAgents={specializedAgents}
                agentsLoading={agentsLoading}
                agentsError={agentsError}
                missingAgentId={agentId && agentId !== "echo" ? agentId : undefined}
                onSelectAgent={handleSelectAgent}
              />
            ) : (
              <AgentChatView agent={selectedAgent} />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
