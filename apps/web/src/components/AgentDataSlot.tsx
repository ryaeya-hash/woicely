import { useCallback, useEffect, useState } from "react";
import { API_BASE_URL, getToken } from "../lib/auth";

interface SavedNoteItem {
  id: number;
  title?: string;
  body?: string;
  text?: string;
  created_at: string;
}

const DATA_SLOT_AGENTS = new Set<string>(["echo"]);

export function hasAgentDataPanel(agentId: string): boolean {
  return DATA_SLOT_AGENTS.has(agentId);
}

interface AgentDataSlotProps {
  agentId: string;
  agentName: string;
}

/**
 * Fixed optional Data tab slot inside the agent screen.
 * Uses only cohesive CSS theme variables, zero neon highlights, and comfortable readable text sizes.
 */
export function AgentDataSlot({ agentId, agentName }: AgentDataSlotProps) {
  const [notes, setNotes] = useState<SavedNoteItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const token = getToken();
    if (!DATA_SLOT_AGENTS.has(agentId) || !token) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/agents/echo/notes`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        throw new Error(`Could not load saved data (${response.status}).`);
      }
      const payload = await response.json();
      setNotes(payload as SavedNoteItem[]);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Could not load saved data.",
      );
    } finally {
      setLoading(false);
    }
  }, [agentId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return (
    <div data-kit="agent-data-slot" className="space-y-5 py-2">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
        <div>
          <h3 className="text-lg font-bold text-[var(--text)] sm:text-xl">
            {agentName} saved items
          </h3>
          <p className="text-base text-[var(--text-muted)]">
            Structured records scoped strictly to your account
          </p>
        </div>
        <span
          className="rounded-2xl px-3.5 py-1 text-base font-bold text-white"
          style={{ backgroundColor: "var(--accent)" }}
        >
          {notes.length}
        </span>
      </div>

      {loading ? (
        <p className="py-6 text-center text-base text-[var(--text-muted)]">
          Loading saved data...
        </p>
      ) : (
        <>
          {error && (
            <p
              role="alert"
              className="rounded-2xl border border-red-400/45 bg-red-950/35 px-4 py-3 text-base text-white"
            >
              {error}
            </p>
          )}

          {notes.length === 0 ? (
            <p className="py-8 text-center text-base text-[var(--text-muted)]">
              No saved items yet. Ask {agentName} to save a note and confirm the action card.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {notes.map((note) => (
                <li
                  key={note.id}
                  className="rounded-2xl border border-[var(--border)] bg-[var(--bg)]/75 px-4 py-3"
                >
                  <p className="text-base font-semibold text-[var(--text)]">
                    {note.title || "Note"}
                  </p>
                  <p className="mt-1 text-base text-[var(--text-muted)]">
                    {note.body ?? note.text}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
