import { useCallback, useEffect, useState, type FormEvent } from "react";
import { API_BASE_URL, getToken } from "../lib/auth";

interface SavedNoteItem {
  id: number;
  title?: string;
  body?: string;
  text?: string;
  created_at: string;
}

interface NestaCheckInItem {
  id: number;
  status: string;
  mood_note: string;
  created_at: string;
}

interface NestaReminderItem {
  id: number;
  title: string;
  schedule_time: string;
  created_by_role: string;
  status: string;
  created_at: string;
}

interface NestaCaregiverLinkItem {
  id: number;
  caregiver_email: string;
  caregiver_name: string;
  signed_up: boolean;
  created_at: string;
}

interface NestaScheduleItem {
  id: number;
  set_by_email: string;
  set_by_name: string;
  label: string;
  scheduled_time: string;
  active: boolean;
  last_completed_date?: string | null;
}

interface NestaConnectedMember {
  member_id: number;
  member_name: string;
  member_email: string;
  latest_checkin: NestaCheckInItem | null;
  reminders: NestaReminderItem[];
  checkin_schedules: NestaScheduleItem[];
}

interface NestaOverview {
  current_user_email: string;
  checkins: NestaCheckInItem[];
  reminders: NestaReminderItem[];
  caregivers: NestaCaregiverLinkItem[];
  schedules: NestaScheduleItem[];
  caring_for: NestaConnectedMember[];
}

const DATA_SLOT_AGENTS = new Set<string>(["echo", "nesta"]);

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
  const [nestaOverview, setNestaOverview] = useState<NestaOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [caregiverEmail, setCaregiverEmail] = useState("");
  const [caregiverName, setCaregiverName] = useState("");
  const [pendingCaregiver, setPendingCaregiver] = useState<{
    email: string;
    name: string;
  } | null>(null);
  const [savingCaregiver, setSavingCaregiver] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [scheduleLabel, setScheduleLabel] = useState("Evening Care Check-in");
  const [scheduleTime, setScheduleTime] = useState("20:00");
  const [pendingSchedule, setPendingSchedule] = useState<{
    memberEmail: string;
    memberName: string;
    label: string;
    time: string;
  } | null>(null);
  const [savingSchedule, setSavingSchedule] = useState(false);

  const loadData = useCallback(async () => {
    const token = getToken();
    if (!DATA_SLOT_AGENTS.has(agentId) || !token) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    const endpoint =
      agentId === "nesta" ? "/agents/nesta/overview" : "/agents/echo/notes";
    try {
      const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        throw new Error(`Could not load saved data (${response.status}).`);
      }
      const payload = await response.json();
      if (agentId === "nesta") {
        setNestaOverview(payload as NestaOverview);
      } else {
        setNotes(payload as SavedNoteItem[]);
      }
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

  function handlePrepareCaregiver(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanedEmail = caregiverEmail.trim().toLowerCase();
    if (!cleanedEmail || !cleanedEmail.includes("@")) {
      setError("Enter a valid caregiver Gmail address.");
      return;
    }
    setError(null);
    setPendingCaregiver({
      email: cleanedEmail,
      name: caregiverName.trim(),
    });
  }

  async function handleConfirmCaregiver() {
    const token = getToken();
    if (!pendingCaregiver || !token || savingCaregiver) {
      return;
    }
    setSavingCaregiver(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/agents/nesta/caregivers`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          caregiver_email: pendingCaregiver.email,
          caregiver_name: pendingCaregiver.name || null,
        }),
      });
      if (!response.ok) {
        throw new Error(`Could not link caregiver (${response.status}).`);
      }
      setCaregiverEmail("");
      setCaregiverName("");
      setPendingCaregiver(null);
      await loadData();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Could not link caregiver.",
      );
    } finally {
      setSavingCaregiver(false);
    }
  }

  async function handleRemoveCaregiver(linkId: number) {
    const token = getToken();
    if (!token) {
      return;
    }
    try {
      const response = await fetch(
        `${API_BASE_URL}/agents/nesta/caregivers/${linkId}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (response.ok) {
        await loadData();
      }
    } catch {
      // Ignore transient errors cleanly.
    }
  }

  async function handleCopyCaregiverInvite(email: string) {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "http://localhost:5173";
    const message = `Open Woicly at ${origin}, sign in with ${email}, and open Nesta to see my daily check-ins and reminders.`;
    try {
      await navigator.clipboard.writeText(message);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      // Clipboard unavailable cleanly ignored.
    }
  }

  async function handleConfirmSchedule() {
    const token = getToken();
    if (!pendingSchedule || !token || savingSchedule) {
      return;
    }
    setSavingSchedule(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/agents/nesta/schedules`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          for_member_email: pendingSchedule.memberEmail,
          label: pendingSchedule.label.trim() || "Daily Care Check-in",
          scheduled_time: pendingSchedule.time.trim() || "09:00",
        }),
      });
      if (!response.ok) {
        throw new Error(`Could not save check-in schedule (${response.status}).`);
      }
      setPendingSchedule(null);
      await loadData();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Could not save check-in schedule.",
      );
    } finally {
      setSavingSchedule(false);
    }
  }

  const itemCount =
    agentId === "nesta"
      ? (nestaOverview?.reminders.length ?? 0) +
      (nestaOverview?.checkins.length ?? 0) +
      (nestaOverview?.caregivers.length ?? 0)
      : notes.length;

  return (
    <div data-kit="agent-data-slot" className="space-y-5 py-2">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
        <div>
          <h3 className="text-lg font-bold text-[var(--text)] sm:text-xl">
            {agentId === "nesta" ? "Nesta Care Overview" : `${agentName} saved items`}
          </h3>
          <p className="text-base text-[var(--text-muted)]">
            {agentId === "nesta"
              ? "Already signed in with Woicly — connect family caregivers anytime via Gmail"
              : "Structured records scoped strictly to your account"}
          </p>
        </div>
        <span
          className="rounded-2xl px-3.5 py-1 text-base font-bold text-white"
          style={{ backgroundColor: "var(--accent)" }}
        >
          {itemCount}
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

          {agentId === "nesta" ? (
            <div className="space-y-6">
              {/* Caregivers Connected via Gmail */}
              <div className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--bg)]/70 p-5">
                <div>
                  <h4 className="text-lg font-bold text-[var(--text)]">
                    Connect Caregiver by Gmail
                  </h4>
                  <p className="mt-1 text-base text-[var(--text-muted)]">
                    You do not need a separate Nesta login. Your caregiver just opens Woicly and signs in with their Gmail to see your check-ins.
                  </p>
                </div>

                {!pendingCaregiver ? (
                  <form
                    onSubmit={handlePrepareCaregiver}
                    className="flex flex-wrap gap-2.5"
                  >
                    <input
                      type="email"
                      value={caregiverEmail}
                      onChange={(e) => setCaregiverEmail(e.target.value)}
                      placeholder="Caregiver Gmail (e.g. priya@gmail.com)"
                      className="min-h-12 min-w-[220px] flex-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-base text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={caregiverName}
                      onChange={(e) => setCaregiverName(e.target.value)}
                      placeholder="Name or relation (optional)"
                      className="min-h-12 min-w-[180px] rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-base text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="min-h-12 cursor-pointer rounded-2xl px-6 py-2.5 text-base font-bold text-white"
                      style={{ backgroundColor: "var(--accent)" }}
                    >
                      Connect
                    </button>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-base">
                    <span className="text-[var(--text)]">
                      Connect <strong>{pendingCaregiver.email}</strong> as caregiver?
                    </span>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        disabled={savingCaregiver}
                        onClick={() => void handleConfirmCaregiver()}
                        className="min-h-11 cursor-pointer rounded-2xl px-5 py-2 text-base font-bold text-white"
                        style={{ backgroundColor: "var(--accent)" }}
                      >
                        {savingCaregiver ? "Linking..." : "Confirm"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingCaregiver(null)}
                        className="min-h-11 cursor-pointer rounded-2xl border border-[var(--border)] px-5 py-2 text-base font-semibold text-[var(--text)]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {nestaOverview && nestaOverview.caregivers.length > 0 && (
                  <ul className="space-y-3 pt-1">
                    {nestaOverview.caregivers.map((cg) => (
                      <li
                        key={cg.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/90 px-4 py-3.5"
                      >
                        <div className="min-w-0">
                          <p className="text-base font-bold text-[var(--text)]">
                            {cg.caregiver_name}
                          </p>
                          <p className="text-base text-[var(--text-muted)]">
                            {cg.caregiver_email}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span
                            className="rounded-2xl px-3.5 py-1.5 text-base font-semibold"
                            style={{
                              color: cg.signed_up ? "white" : "var(--text)",
                              backgroundColor: cg.signed_up
                                ? "var(--accent)"
                                : "color-mix(in srgb, var(--accent) 14%, var(--bg))",
                            }}
                          >
                            {cg.signed_up ? "Connected" : "Waiting for Gmail sign-in"}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleCopyCaregiverInvite(cg.caregiver_email)}
                            className="min-h-11 cursor-pointer rounded-2xl border border-[var(--border)] px-4 py-1.5 text-base font-semibold text-[var(--text)] hover:border-[var(--accent)]"
                          >
                            {copiedInvite ? "Copied!" : "Copy invite"}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRemoveCaregiver(cg.id)}
                            className="min-h-11 cursor-pointer rounded-2xl border border-[var(--border)] px-4 py-1.5 text-base font-semibold text-[var(--text-muted)] hover:text-[var(--text)]"
                          >
                            Remove
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Caregiver View: Connected Family Members */}
              {nestaOverview && nestaOverview.caring_for.length > 0 && (
                <div className="space-y-3">
                  <h4 className="text-lg font-bold text-[var(--text)]">
                    Family Members Connected to Your Gmail
                  </h4>
                  {nestaOverview.caring_for.map((member) => (
                    <div
                      key={member.member_id}
                      className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg)]/80 p-5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-lg font-bold text-[var(--text)]">
                            {member.member_name}
                          </p>
                          <p className="text-base text-[var(--text-muted)]">
                            {member.member_email}
                          </p>
                        </div>
                        <span
                          className="rounded-2xl px-4 py-1.5 text-base font-bold text-white"
                          style={{ backgroundColor: "var(--accent)" }}
                        >
                          {member.latest_checkin
                            ? member.latest_checkin.status === "good"
                              ? "Doing well"
                              : "Needs follow-up"
                            : "No check-in today"}
                        </span>
                      </div>
                      {member.latest_checkin && (
                        <p className="text-base text-[var(--text)]">
                          Latest note: &ldquo;{member.latest_checkin.mood_note}&rdquo;
                        </p>
                      )}
                      {member.reminders.length > 0 && (
                        <p className="text-base text-[var(--text-muted)]">
                          {member.reminders.filter((r) => r.status === "pending").length}{" "}
                          pending reminder(s)
                        </p>
                      )}
                      {member.checkin_schedules.length > 0 && (
                        <p className="text-base text-[var(--text-muted)]">
                          Scheduled check-ins:{" "}
                          {member.checkin_schedules
                            .map((s) => `${s.label} (${s.scheduled_time})`)
                            .join(", ")}
                        </p>
                      )}

                      {pendingSchedule?.memberEmail === member.member_email ? (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-base">
                          <span className="text-[var(--text)]">
                            Set automatic check-in <strong>{pendingSchedule.label}</strong> at{" "}
                            <strong>{pendingSchedule.time}</strong> for {member.member_name}?
                          </span>
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              disabled={savingSchedule}
                              onClick={() => void handleConfirmSchedule()}
                              className="min-h-11 cursor-pointer rounded-2xl px-5 py-2 text-base font-bold text-white"
                              style={{ backgroundColor: "var(--accent)" }}
                            >
                              {savingSchedule ? "Saving..." : "Confirm"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingSchedule(null)}
                              className="min-h-11 cursor-pointer rounded-2xl border border-[var(--border)] px-4 py-2 text-base text-[var(--text)]"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2.5 pt-1">
                          <input
                            type="text"
                            value={scheduleLabel}
                            onChange={(e) => setScheduleLabel(e.target.value)}
                            placeholder="Check-in label"
                            className="min-h-12 min-w-[180px] flex-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-base text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                          />
                          <input
                            type="text"
                            value={scheduleTime}
                            onChange={(e) => setScheduleTime(e.target.value)}
                            placeholder="HH:MM or anytime"
                            className="min-h-12 w-36 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-base text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setPendingSchedule({
                                memberEmail: member.member_email,
                                memberName: member.member_name,
                                label: scheduleLabel,
                                time: scheduleTime,
                              })
                            }
                            className="min-h-12 cursor-pointer rounded-2xl px-5 py-2 text-base font-bold text-white"
                            style={{ backgroundColor: "var(--accent)" }}
                          >
                            Set Check-in
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Active Automatic Check-in Schedules for User */}
              {nestaOverview && nestaOverview.schedules.length > 0 && (
                <div>
                  <h4 className="mb-2.5 text-lg font-bold text-[var(--text)]">
                    Automatic Check-in Schedule (Set by Caregivers)
                  </h4>
                  <ul className="space-y-2.5">
                    {nestaOverview.schedules.map((sched) => (
                      <li
                        key={sched.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg)]/80 px-4 py-3 text-base"
                      >
                        <div>
                          <p className="font-bold text-[var(--text)]">{sched.label}</p>
                          <p className="text-base text-[var(--text-muted)]">
                            {sched.scheduled_time} · set by {sched.set_by_name}
                          </p>
                        </div>
                        <span
                          className="rounded-2xl px-3.5 py-1 text-base font-bold text-white"
                          style={{ backgroundColor: "var(--accent)" }}
                        >
                          Active daily
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* User's Own Reminders */}
              <div>
                <h4 className="mb-2.5 text-lg font-bold text-[var(--text)]">
                  Reminders
                </h4>
                {!nestaOverview || nestaOverview.reminders.length === 0 ? (
                  <p className="rounded-2xl border border-[var(--border)] bg-[var(--bg)]/60 px-4 py-5 text-center text-base text-[var(--text-muted)]">
                    No reminders yet. Ask Nesta to add a medicine or daily reminder.
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {nestaOverview.reminders.map((rem) => (
                      <li
                        key={rem.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg)]/80 px-4 py-3.5"
                      >
                        <div className="min-w-0">
                          <p className="text-base font-bold text-[var(--text)]">
                            {rem.title}
                          </p>
                          <p className="text-base text-[var(--text-muted)]">
                            {rem.schedule_time} · set by {rem.created_by_role}
                          </p>
                        </div>
                        <span
                          className="rounded-2xl px-3.5 py-1 text-base font-semibold capitalize"
                          style={{
                            color: rem.status === "completed" ? "var(--text)" : "white",
                            backgroundColor:
                              rem.status === "completed"
                                ? "color-mix(in srgb, var(--accent) 18%, var(--surface))"
                                : "var(--accent)",
                          }}
                        >
                          {rem.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* User's Own Check-ins */}
              <div>
                <h4 className="mb-2.5 text-lg font-bold text-[var(--text)]">
                  Daily Check-ins
                </h4>
                {!nestaOverview || nestaOverview.checkins.length === 0 ? (
                  <p className="rounded-2xl border border-[var(--border)] bg-[var(--bg)]/60 px-4 py-5 text-center text-base text-[var(--text-muted)]">
                    No check-ins recorded yet. Tell Nesta how you are feeling today.
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {nestaOverview.checkins.map((item) => (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg)]/80 px-4 py-3.5"
                      >
                        <p className="text-base text-[var(--text)]">{item.mood_note}</p>
                        <span
                          className="rounded-2xl px-3.5 py-1 text-base font-bold text-white"
                          style={{ backgroundColor: "var(--accent)" }}
                        >
                          {item.status === "good" ? "Doing well" : "Needs family follow-up"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : notes.length === 0 ? (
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
