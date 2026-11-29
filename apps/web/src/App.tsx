import { useEffect, useState } from "react";

interface HealthResponse {
  status: string;
  message: string;
}

type ConnectionState =
  | { kind: "loading" }
  | { kind: "connected"; message: string }
  | { kind: "error"; detail: string };

const API_BASE_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

export function App() {
  const [connection, setConnection] = useState<ConnectionState>({ kind: "loading" });

  useEffect(() => {
    const controller = new AbortController();

    async function checkHealth() {
      try {
        const response = await fetch(`${API_BASE_URL}/health`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const data: HealthResponse = await response.json();
        setConnection({
          kind: "connected",
          message: data.message || "API connected",
        });
      } catch (err) {
        if (controller.signal.aborted) {
          return;
        }
        const detail = err instanceof Error ? err.message : "Unable to reach API";
        setConnection({ kind: "error", detail });
      }
    }

    void checkHealth();
    return () => controller.abort();
  }, []);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 py-12">
      <section className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-sm">
        <div
          aria-hidden="true"
          className="mx-auto mb-6 h-20 w-20 rounded-full shadow-inner"
          style={{ background: "var(--orb)" }}
        />

        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
          Woicely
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
  );
}

export default App;
