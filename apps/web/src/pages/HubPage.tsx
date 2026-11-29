import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { fetchHealth } from "../lib/auth";

type ConnectionState =
  | { kind: "loading" }
  | { kind: "connected"; message: string }
  | { kind: "error"; detail: string };

export function HubPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [connection, setConnection] = useState<ConnectionState>({
    kind: "loading",
  });

  useEffect(() => {
    const controller = new AbortController();

    async function checkHealth() {
      try {
        const data = await fetchHealth(controller.signal);
        setConnection({
          kind: "connected",
          message: data.message || "API connected",
        });
      } catch (err) {
        if (controller.signal.aborted) {
          return;
        }
        const detail =
          err instanceof Error ? err.message : "Unable to reach API";
        setConnection({ kind: "error", detail });
      }
    }

    void checkHealth();
    return () => controller.abort();
  }, []);

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-3.5">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="h-6 w-6 rounded-full"
              style={{ background: "var(--orb)" }}
            />
            <span className="text-sm font-semibold tracking-tight text-zinc-900">
              Woicely
            </span>
          </div>

          <div className="flex items-center gap-4">
            {user && (
              <div className="text-right">
                <p className="text-sm font-medium text-zinc-900">{user.name}</p>
                <p className="text-xs text-zinc-500">{user.email}</p>
              </div>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="cursor-pointer rounded-xl border border-zinc-200 bg-white px-3.5 py-1.5 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100"
            >
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-6 py-12">
        <section className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-sm">
          <div
            aria-hidden="true"
            className="mx-auto mb-6 h-20 w-20 rounded-full shadow-inner"
            style={{ background: "var(--orb)" }}
          />

          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
            Welcome{user ? `, ${user.name}` : ""}
          </h1>
          <p className="mt-2 text-sm text-zinc-500">
            Multi-agent voice assistant hub
          </p>

          <div className="mt-6 flex items-center justify-center gap-2 rounded-full border border-zinc-200 bg-zinc-50 px-4 py-2 text-sm font-medium">
            {connection.kind === "loading" && (
              <>
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-zinc-400" />
                <span className="text-zinc-600">Checking API...</span>
              </>
            )}
            {connection.kind === "connected" && (
              <>
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                <span className="text-emerald-700">{connection.message}</span>
              </>
            )}
            {connection.kind === "error" && (
              <>
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                <span className="text-rose-700">
                  API disconnected ({connection.detail})
                </span>
              </>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
