import { useCallback, useEffect, useState, type FormEvent } from "react";
import { getToken } from "../lib/auth";
import {
  createMemory,
  deleteMemory,
  fetchMemories,
  type AgentMemoryItem,
} from "../lib/memories";

interface MemoryPanelProps {
  agentId: string;
  agentName: string;
}

/**
 * Compact per-agent user memory viewer & editor (device info, preferences, facts).
 */
export function MemoryPanel({ agentId, agentName }: MemoryPanelProps) {
  const [memories, setMemories] = useState<AgentMemoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newFact, setNewFact] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const token = getToken();
    if (!token) {
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const rows = await fetchMemories(token, agentId);
      setMemories(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load memories.");
    } finally {
      setLoading(false);
    }
  }, [agentId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = newFact.trim();
    const token = getToken();
    if (!cleaned || !token || saving) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await createMemory(token, agentId, cleaned);
      setMemories((prev) => [created, ...prev]);
      setNewFact("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save memory.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: number) {
    const token = getToken();
    if (!token) {
      return;
    }
    setError(null);
    try {
      await deleteMemory(token, id);
      setMemories((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete memory.");
    }
  }

  return (
    <div className="mb-4 rounded-2xl border border-[var(--border)] bg-[var(--bg)]/85 p-4 backdrop-blur-md">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--text-muted)]">
            {agentName} Memory
          </h4>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Saved facts + recent prior chats are automatically remembered across sessions.
          </p>
        </div>
        <span className="text-xs text-[var(--text-muted)]">
          {memories.length} saved
        </span>
      </div>

      <form onSubmit={handleAdd} className="mb-3 flex items-center gap-2">
        <input
          type="text"
          value={newFact}
          onChange={(e) => setNewFact(e.target.value)}
          disabled={saving}
          maxLength={500}
          placeholder="Add a memory (e.g., I use Windows 11, prefer short replies)..."
          className="min-h-10 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
        />
        <button
          type="submit"
          disabled={saving || !newFact.trim()}
          className="theme-transition min-h-10 cursor-pointer rounded-xl px-4 text-xs font-semibold text-white hover:opacity-95 disabled:cursor-default disabled:opacity-40"
          style={{
            background: "linear-gradient(135deg, var(--accent), var(--accent-2))",
          }}
        >
          {saving ? "Saving..." : "Remember"}
        </button>
      </form>

      {error && (
        <p className="mb-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {error}
        </p>
      )}

      {loading ? (
        <p className="py-2 text-xs text-[var(--text-muted)]">Loading memory...</p>
      ) : memories.length === 0 ? (
        <p className="py-1 text-xs text-[var(--text-muted)]">
          No explicit facts saved yet. Prior chats are still recalled automatically.
        </p>
      ) : (
        <ul className="max-h-40 space-y-1.5 overflow-y-auto">
          {memories.map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)]/80 px-3 py-2 text-sm text-[var(--text)]"
            >
              <span className="min-w-0 flex-1 break-words">{item.fact}</span>
              <button
                type="button"
                onClick={() => void handleDelete(item.id)}
                aria-label="Delete memory"
                className="shrink-0 cursor-pointer rounded-lg px-2 py-1 text-xs text-[var(--text-muted)] hover:bg-rose-500/15 hover:text-rose-400"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
