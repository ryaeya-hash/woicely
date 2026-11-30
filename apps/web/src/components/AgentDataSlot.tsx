import { useEffect, useState } from "react";
import { API_BASE_URL, getToken } from "../lib/auth";

interface SavedNoteItem {
  id: number;
  title: string;
  body: string;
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
 * Fixed optional Data tab slot inside the locked agent screen.
 * Uses only kit components and CSS theme variables; assistants cannot replace the screen chrome.
 */
export function AgentDataSlot({ agentId, agentName }: AgentDataSlotProps) {
  const [notes, setNotes] = useState<SavedNoteItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const token = getToken();
    if (agentId !== "echo" || !token) {
      setLoading(false);
      return () => {
        active = false;
      };
    }

    setLoading(true);
    setError(null);
    fetch(`${API_BASE_URL}/agents/echo/notes`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Could not load saved notes (${response.status}).`);
        }
        return (await response.json()) as SavedNoteItem[];
      })
      .then((rows) => {
        if (active) {
          setNotes(rows);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Could not load saved notes.",
          );
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [agentId]);

  return (
    <div data-kit="agent-data-slot" className="space-y-3 py-2">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text)]">
            {agentName} saved items
          </h3>
          <p className="text-xs text-[var(--text-muted)]">
            Structured records scoped strictly to your account
          </p>
        </div>
        <span
          className="rounded-full px-2.5 py-0.5 text-xs font-semibold"
          style={{
            color: "var(--accent)",
            backgroundColor: "color-mix(in srgb, var(--accent) 14%, transparent)",
          }}
        >
          {notes.length}
        </span>
      </div>

      {loading ? (
        <p className="py-6 text-center text-sm text-[var(--text-muted)]">
          Loading saved data...
        </p>
      ) : error ? (
        <p
          role="alert"
          className="rounded-2xl border border-rose-400/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
        >
          {error}
        </p>
      ) : notes.length === 0 ? (
        <p className="py-8 text-center text-sm text-[var(--text-muted)]">
          No saved items yet. Ask {agentName} to save a note and confirm the action card.
        </p>
      ) : (
        <ul className="space-y-2.5">
          {notes.map((note) => (
            <li
              key={note.id}
              className="rounded-2xl border border-[var(--border)] bg-[var(--bg)]/75 px-4 py-3"
            >
              <p className="text-sm font-semibold text-[var(--text)]">
                {note.title}
              </p>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                {note.body}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
