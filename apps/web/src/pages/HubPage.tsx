import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { LockedAgentScreen } from "../agent-kit";
import { BrandLogo } from "../components/BrandLogo";
import { HomeHubView } from "../components/HomeHubView";
import { HomeWaveBackdrop } from "../components/HomeWaveBackdrop";
import { SettingsView } from "../components/SettingsView";
import { Sidebar, type ActiveNavTarget } from "../components/Sidebar";
import { ThemeToggle } from "../components/ThemeToggle";
import { TodoPage } from "./TodoPage";
import { NoteBloomWorkspace } from "../components/NoteBloomWorkspace";
import {
  AgentChatProvider,
  useAgentChatContext,
} from "../context/AgentChatContext";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import {
  API_BASE_URL,
  fetchAgents,
  fetchHealth,
  getToken,
  type AgentSummary,
} from "../lib/auth";
import { getDefaultAgentId } from "../lib/defaultAgent";
import type {
  PendingAgentHandoff,
  VoiceCommandAction,
} from "../lib/voiceCommandRouter";

type ConnectionState =
  | { kind: "loading" }
  | { kind: "connected"; message: string }
  | { kind: "error"; detail: string };

interface HubPageProps {
  section?: "hub" | "settings";
}

export function HubPage({ section = "hub" }: HubPageProps) {
  const { user, logout } = useAuth();
  const { colorMode, toggleColorMode, setAgentTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const { agentId } = useParams<{ agentId?: string }>();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [pendingHandoff, setPendingHandoff] =
    useState<PendingAgentHandoff | null>(null);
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

  // If the user pinned an assistant (e.g. NESTA) as their default startup screen,
  // automatically open it whenever visiting /app unless Home was tapped manually.
  useEffect(() => {
    const manualHome = Boolean(
      (location.state as { manualHome?: boolean } | null)?.manualHome,
    );
    if (isSettings || agentId || manualHome || agentsLoading) {
      return;
    }
    const defaultId = getDefaultAgentId();
    if (defaultId && specializedAgents.some((item) => item.id === defaultId)) {
      navigate(`/app/agents/${defaultId}`, { replace: true });
    }
  }, [agentId, agentsLoading, isSettings, location.state, navigate, specializedAgents]);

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
    navigate("/app", { state: { manualHome: true } });
  }

  function handleSelectAgent(id: string) {
    navigate(`/app/agents/${id}`);
  }

  function handleVoiceCommand(action: VoiceCommandAction) {
    if (action.type === "set_theme") {
      if (action.mode !== colorMode) {
        toggleColorMode();
      }
      return;
    }
    if (action.type === "open_home") {
      setPendingHandoff(null);
      handleSelectHome();
      return;
    }
    if (action.type === "open_agent") {
      const targetExists = agents.some((item) => item.id === action.agentId);
      if (
        !targetExists &&
        action.agentId !== "translator" &&
        action.agentId !== "nesta" &&
        action.agentId !== "todo" &&
        action.agentId !== "notebloom"
      ) {
        return;
      }
      const nextHandoff: PendingAgentHandoff | null =
        action.forwardText ||
        action.sourceLang ||
        action.targetLang ||
        action.customTargetName
          ? {
              targetAgentId: action.agentId,
              sourceLang: action.sourceLang,
              targetLang: action.targetLang,
              customTargetName: action.customTargetName,
              forwardText: action.forwardText,
              issuedAt: Date.now(),
            }
          : null;
      setPendingHandoff(nextHandoff);
      navigate(`/app/agents/${action.agentId}`, {
        state: nextHandoff ? { pendingHandoff: nextHandoff } : undefined,
      });
    }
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

  const activeViewingAgentId = isSettings ? null : (selectedAgent?.id ?? "echo");

  return (
    <AgentChatProvider activeViewingAgentId={activeViewingAgentId}>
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
            {!isSettings && (
              <HomeWaveBackdrop variant={selectedAgent?.id ?? "home"} />
            )}

            <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 py-10 md:px-12 md:py-14">
              <BackgroundActivityBanner
                agents={agents}
                activeViewingAgentId={activeViewingAgentId}
                onOpenHome={handleSelectHome}
                onOpenAgent={handleSelectAgent}
              />

              <NestaGlobalAlertBanner
                activeViewingAgentId={activeViewingAgentId}
                onOpenNesta={() => handleSelectAgent("nesta")}
              />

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
                  onVoiceCommand={handleVoiceCommand}
                />
              ) : selectedAgent.id === "notebloom" ? (
                <NoteBloomWorkspace userName={user?.name} />
              ) : selectedAgent.id === "todo" ? (
                <TodoPage
                  embedded
                  onVoiceCommand={handleVoiceCommand}
                  pendingHandoff={
                    pendingHandoff?.targetAgentId === "todo"
                      ? pendingHandoff
                      : null
                  }
                  onConsumeHandoff={() => setPendingHandoff(null)}
                />
              ) : (
                <LockedAgentScreen
                  agent={selectedAgent}
                  userName={user?.name}
                  onVoiceCommand={handleVoiceCommand}
                  pendingHandoff={
                    pendingHandoff?.targetAgentId === selectedAgent.id
                      ? pendingHandoff
                      : null
                  }
                  onConsumeHandoff={() => setPendingHandoff(null)}
                />
              )}
            </div>
          </main>
        </div>
      </div>
    </AgentChatProvider>
  );
}

interface BackgroundActivityBannerProps {
  agents: AgentSummary[];
  activeViewingAgentId: string | null;
  onOpenHome: () => void;
  onOpenAgent: (agentId: string) => void;
}

/**
 * Shows compact notifications at the top of the current workspace whenever
 * another assistant is working in the background or has a finished reply ready.
 */
function BackgroundActivityBanner({
  agents,
  activeViewingAgentId,
  onOpenHome,
  onOpenAgent,
}: BackgroundActivityBannerProps) {
  const { sessions } = useAgentChatContext();

  const entries = Object.entries(sessions).filter(
    ([id, session]) =>
      id !== activeViewingAgentId &&
      (session.hasUnreadReply || session.isStreaming),
  );

  if (entries.length === 0) {
    return null;
  }

  return (
    <div
      role="status"
      className="mb-6 flex flex-wrap items-center justify-center gap-2.5"
    >
      {entries.map(([id, session]) => {
        const meta = agents.find((item) => item.id === id);
        const label = id === "echo" ? "Woicly (Home)" : (meta?.name ?? id);
        const accent =
          id === "echo" ? "var(--brand-3)" : (meta?.accent ?? "var(--accent-2)");
        const handleClick = () => {
          if (id === "echo") {
            onOpenHome();
          } else {
            onOpenAgent(id);
          }
        };

        if (session.hasUnreadReply) {
          return (
            <button
              key={`ready-${id}`}
              type="button"
              onClick={handleClick}
              className="theme-transition inline-flex cursor-pointer items-center gap-2 rounded-full border bg-[var(--surface)]/90 px-4 py-2 text-xs font-semibold text-[var(--text)] shadow-sm backdrop-blur-md hover:-translate-y-0.5 sm:text-sm"
              style={{
                borderColor: `color-mix(in srgb, ${accent} 55%, var(--border))`,
                boxShadow: `0 6px 20px -10px ${accent}`,
              }}
            >
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: accent }}
              />
              <span>{label} reply is ready</span>
              <span className="opacity-75" aria-hidden="true">
                →
              </span>
            </button>
          );
        }

        return (
          <button
            key={`working-${id}`}
            type="button"
            onClick={handleClick}
            className="theme-transition inline-flex cursor-pointer items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)]/75 px-4 py-1.5 text-xs font-medium text-[var(--text-muted)] backdrop-blur-md hover:text-[var(--text)]"
          >
            <span
              aria-hidden="true"
              className="h-2 w-2 animate-pulse rounded-full"
              style={{ backgroundColor: accent }}
            />
            <span>{label} is thinking...</span>
          </button>
        );
      })}
    </div>
  );
}

interface NestaUnreadNotification {
  id: number;
  kind: string;
  message: string;
}

function NestaGlobalAlertBanner({
  activeViewingAgentId,
  onOpenNesta,
}: {
  activeViewingAgentId: string | null;
  onOpenNesta: () => void;
}) {
  const [alerts, setAlerts] = useState<NestaUnreadNotification[]>([]);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      const token = getToken();
      if (!token) {
        return;
      }
      try {
        const res = await fetch(
          `${API_BASE_URL}/agents/nesta/notifications?unread_only=true`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (res.ok && active) {
          setAlerts((await res.json()) as NestaUnreadNotification[]);
        }
      } catch {
        // Ignore transient offline errors.
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 20000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [activeViewingAgentId]);

  if (alerts.length === 0 || activeViewingAgentId === "nesta") {
    return null;
  }

  async function handleDismissAll() {
    const token = getToken();
    if (!token) {
      return;
    }
    await fetch(`${API_BASE_URL}/agents/nesta/notifications/read-all`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
    setAlerts([]);
  }

  const latest = alerts[0];
  const isUrgent = latest.kind === "sos" || latest.kind === "checkin_alert";

  return (
    <div
      role="alert"
      className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-3.5 text-base ${
        isUrgent
          ? "border-red-500/60 bg-red-950/50 text-white"
          : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
      }`}
    >
      <span className="font-semibold">
        Nesta Alert{alerts.length > 1 ? ` (${alerts.length})` : ""}:{" "}
        {latest.message}
      </span>
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onOpenNesta}
          className="min-h-10 cursor-pointer rounded-xl bg-white/15 px-4 py-1.5 text-base font-bold hover:bg-white/25"
        >
          Open Nesta
        </button>
        <button
          type="button"
          onClick={() => void handleDismissAll()}
          className="min-h-10 cursor-pointer rounded-xl px-3 py-1.5 text-base opacity-85 hover:opacity-100"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
