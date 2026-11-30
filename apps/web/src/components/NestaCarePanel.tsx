import { useCallback, useEffect, useRef, useState } from "react";
import { API_BASE_URL, getToken } from "../lib/auth";
import { getDefaultAgentId, setDefaultAgentId } from "../lib/defaultAgent";
import type { VoiceLangCode } from "../voice";
import { getNestaCopy, playGentleCheckInChime } from "./nestaI18n";

interface DueCheckInSchedule {
  id: number;
  set_by_email: string;
  set_by_name: string;
  label: string;
  scheduled_time: string;
}

interface NestaNotificationItem {
  id: number;
  sender_name: string;
  kind: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

interface NestaPanelOverview {
  due_checkins: DueCheckInSchedule[];
  notifications: NestaNotificationItem[];
  unread_count: number;
}

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
}

interface NestaCarePanelProps {
  userName?: string | null;
  voiceLang: VoiceLangCode;
  onSelectVoiceLang: (lang: VoiceLangCode) => void;
  onSpeak?: (text: string) => void;
}

function getLocalDateAndTime(): { localDate: string; localTime: string } {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    localDate: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    localTime: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
  };
}

/**
 * Elder-friendly Nesta Control & Care Bar:
 * - No tiny text (minimum 16px everywhere) and zero neon glows
 * - All non-SOS buttons match Nesta's active theme colour cleanly
 * - Big SOS button (keeps emergency red), Devanagari language pills, Screen Wake Lock, & Default Startup option
 */
export function NestaCarePanel({
  userName,
  voiceLang,
  onSelectVoiceLang,
  onSpeak,
}: NestaCarePanelProps) {
  const copy = getNestaCopy(voiceLang);

  const [overview, setOverview] = useState<NestaPanelOverview | null>(null);
  const [sosConfirming, setSosConfirming] = useState(false);
  const [sosCountdown, setSosCountdown] = useState<number | null>(null);
  const [sosBusy, setSosBusy] = useState(false);
  const [sosResult, setSosResult] = useState<string | null>(null);
  const [checkinBusyId, setCheckinBusyId] = useState<number | null>(null);
  const [isDefaultStartup, setIsDefaultStartup] = useState<boolean>(
    () => getDefaultAgentId() === "nesta",
  );
  const [keepAwakeEnabled, setKeepAwakeEnabled] = useState<boolean>(true);
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | "unsupported">(() =>
    typeof window !== "undefined" && "Notification" in window
      ? window.Notification.permission
      : "unsupported",
  );

  const wakeSentinelRef = useRef<WakeLockSentinelLike | null>(null);
  const promptedScheduleIdsRef = useRef<Set<number>>(new Set());
  const seenNotificationIdsRef = useRef<Set<number>>(new Set());
  const onSpeakRef = useRef(onSpeak);
  onSpeakRef.current = onSpeak;
  const copyRef = useRef(copy);
  copyRef.current = copy;

  useEffect(() => {
    let cancelled = false;
    const nav =
      typeof navigator !== "undefined"
        ? (navigator as unknown as {
          wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
        })
        : undefined;

    async function acquireWakeLock() {
      if (!keepAwakeEnabled || !nav?.wakeLock || cancelled) {
        return;
      }
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      try {
        if (wakeSentinelRef.current && !wakeSentinelRef.current.released) {
          setWakeLockActive(true);
          return;
        }
        const sentinel = await nav.wakeLock.request("screen");
        if (cancelled) {
          await sentinel.release().catch(() => { });
          return;
        }
        wakeSentinelRef.current = sentinel;
        setWakeLockActive(true);
      } catch {
        setWakeLockActive(false);
      }
    }

    function releaseWakeLock() {
      if (wakeSentinelRef.current) {
        void wakeSentinelRef.current.release().catch(() => { });
        wakeSentinelRef.current = null;
      }
      setWakeLockActive(false);
    }

    if (keepAwakeEnabled) {
      void acquireWakeLock();
    } else {
      releaseWakeLock();
    }

    const handleVisibility = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible" && keepAwakeEnabled) {
        void acquireWakeLock();
      }
    };
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibility);
    }

    return () => {
      cancelled = true;
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibility);
      }
      releaseWakeLock();
    };
  }, [keepAwakeEnabled]);

  const fetchOverview = useCallback(async () => {
    const token = getToken();
    if (!token) {
      return;
    }
    const { localDate, localTime } = getLocalDateAndTime();
    try {
      const response = await fetch(
        `${API_BASE_URL}/agents/nesta/overview?local_date=${encodeURIComponent(localDate)}&local_time=${encodeURIComponent(localTime)}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!response.ok) {
        return;
      }
      const data = (await response.json()) as NestaPanelOverview;
      setOverview(data);

      const unread = data.notifications.filter((n) => !n.is_read);
      for (const notif of unread) {
        if (!seenNotificationIdsRef.current.has(notif.id)) {
          seenNotificationIdsRef.current.add(notif.id);
          if (
            typeof window !== "undefined" &&
            "Notification" in window &&
            window.Notification.permission === "granted"
          ) {
            new window.Notification("Nesta Care Alert", {
              body: notif.message,
            });
          }
        }
      }

      const firstDue = data.due_checkins[0];
      if (firstDue && !promptedScheduleIdsRef.current.has(firstDue.id)) {
        promptedScheduleIdsRef.current.add(firstDue.id);
        const first = userName?.trim().split(/\s+/)[0] || "there";
        playGentleCheckInChime();
        onSpeakRef.current?.(
          copyRef.current.checkinSpokenCall(
            first,
            firstDue.set_by_name,
            firstDue.label,
          ),
        );
      }
    } catch {
      // Ignore transient offline errors cleanly.
    }
  }, [userName]);

  useEffect(() => {
    void fetchOverview();
    const timer = window.setInterval(() => void fetchOverview(), 15000);
    return () => window.clearInterval(timer);
  }, [fetchOverview]);

  const sendSosNow = useCallback(async () => {
    const token = getToken();
    if (!token || sosBusy) {
      return;
    }
    setSosBusy(true);
    setSosCountdown(null);
    setSosConfirming(false);
    try {
      const response = await fetch(`${API_BASE_URL}/agents/nesta/sos`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          note: "Urgent SOS emergency button pressed in Nesta.",
        }),
      });
      if (response.ok) {
        const result = (await response.json()) as { message: string };
        setSosResult(result.message);
        onSpeakRef.current?.(result.message);
        await fetchOverview();
      } else {
        setSosResult(copyRef.current.sosSentFallback);
      }
    } catch {
      setSosResult(copyRef.current.sosSentFallback);
    } finally {
      setSosBusy(false);
    }
  }, [fetchOverview, sosBusy]);

  useEffect(() => {
    if (sosCountdown === null) {
      return;
    }
    if (sosCountdown <= 0) {
      void sendSosNow();
      return;
    }
    const timer = window.setTimeout(() => {
      setSosCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [sosCountdown, sendSosNow]);

  function handleStartSos() {
    setSosResult(null);
    setSosConfirming(true);
    setSosCountdown(5);
  }

  function handleCancelSos() {
    setSosCountdown(null);
    setSosConfirming(false);
  }

  function handleToggleDefaultStartup() {
    const next = !isDefaultStartup;
    setDefaultAgentId(next ? "nesta" : null);
    setIsDefaultStartup(next);
  }

  async function handleAnswerCheckIn(
    schedule: DueCheckInSchedule,
    status: "good" | "needs_help",
  ) {
    const token = getToken();
    if (!token || checkinBusyId !== null) {
      return;
    }
    setCheckinBusyId(schedule.id);
    const { localDate } = getLocalDateAndTime();
    try {
      const response = await fetch(
        `${API_BASE_URL}/agents/nesta/checkin-response`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            schedule_id: schedule.id,
            status,
            mood_note:
              status === "good"
                ? `Completed ${schedule.label}: Doing well`
                : `Requested help on ${schedule.label}`,
            local_date: localDate,
          }),
        },
      );
      if (response.ok) {
        onSpeakRef.current?.(
          status === "good" ? copy.goodSpokenAck : copy.helpSpokenAck,
        );
        await fetchOverview();
      }
    } finally {
      setCheckinBusyId(null);
    }
  }

  async function handleMarkAllRead() {
    const token = getToken();
    if (!token) {
      return;
    }
    await fetch(`${API_BASE_URL}/agents/nesta/notifications/read-all`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => { });
    await fetchOverview();
  }

  async function handleEnableDesktopNotifications() {
    if (typeof window === "undefined" || !("Notification" in window)) {
      return;
    }
    const perm = await window.Notification.requestPermission();
    setNotifPerm(perm);
  }

  const unreadNotifications = (overview?.notifications ?? []).filter((n) => !n.is_read);
  const dueCheckins = overview?.due_checkins ?? [];

  return (
    <div data-kit="nesta-care-panel" className="space-y-4">
      {/* Elder Care Control Bar (No tiny text, no neon lights, cohesive theme buttons) */}
      <div className="space-y-5 rounded-3xl border border-[var(--border)] bg-[var(--surface)]/95 p-5 shadow-sm backdrop-blur-md sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex-1">
            {!sosConfirming ? (
              <button
                type="button"
                onClick={handleStartSos}
                disabled={sosBusy}
                className="inline-flex min-h-[68px] w-full cursor-pointer items-center justify-center gap-3 rounded-2xl bg-red-600 px-6 py-4 text-lg font-extrabold tracking-wide text-white shadow-sm transition hover:bg-red-700 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500 disabled:opacity-50 sm:w-auto sm:text-xl"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-6 w-6 shrink-0"
                >
                  <path d="M12 9v4" />
                  <path d="M12 17h.01" />
                  <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
                </svg>
                <span>{copy.sosButton}</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-red-500/60 bg-red-950/50 px-5 py-4 text-lg text-white">
                <span className="font-bold">{copy.sosCountdown(sosCountdown ?? 0)}</span>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void sendSosNow()}
                    className="min-h-12 cursor-pointer rounded-2xl bg-red-600 px-6 py-2.5 text-base font-extrabold text-white hover:bg-red-700"
                  >
                    {copy.sosSendNow}
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelSos}
                    className="min-h-12 cursor-pointer rounded-2xl border border-white/40 bg-transparent px-6 py-2.5 text-base font-bold text-white hover:bg-white/10"
                  >
                    {copy.sosCancel}
                  </button>
                </div>
              </div>
            )}
            <p className="mt-2.5 text-base text-[var(--text-muted)] sm:text-lg">
              {copy.sosSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {notifPerm === "default" && (
              <button
                type="button"
                onClick={() => void handleEnableDesktopNotifications()}
                className="min-h-12 cursor-pointer rounded-2xl px-5 py-2.5 text-base font-semibold text-white transition hover:opacity-95"
                style={{ backgroundColor: "var(--accent)" }}
              >
                {copy.enableAlerts}
              </button>
            )}
            {unreadNotifications.length > 0 && (
              <span
                className="rounded-2xl px-4 py-2 text-base font-bold text-white"
                style={{ backgroundColor: "var(--accent)" }}
              >
                {copy.alertsCount(unreadNotifications.length)}
              </span>
            )}
          </div>
        </div>

        {sosResult && (
          <p
            role="status"
            className="rounded-2xl border border-[var(--border)] px-5 py-3.5 text-base font-semibold text-[var(--text)] sm:text-lg"
            style={{
              backgroundColor: "color-mix(in srgb, var(--accent) 14%, var(--surface))",
            }}
          >
            {sosResult}
          </p>
        )}

        {/* Language Pills + Keep Screen Awake + Default Startup Option (Cohesive Theme Palette) */}
        <div className="flex flex-col gap-4 border-t border-[var(--border)] pt-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-base font-semibold text-[var(--text)]">
              {copy.languageLabel}:
            </span>
            {(
              [
                { code: "en", label: "English" },
                { code: "kn", label: "ಕನ್ನಡ" },
                { code: "hi", label: "हिन्दी" },
                { code: "mr", label: "मराठी" },
              ] as const
            ).map((opt) => {
              const active =
                opt.code === voiceLang ||
                (opt.code === "en" && voiceLang === "hinglish");
              return (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => onSelectVoiceLang(opt.code)}
                  className={`min-h-12 cursor-pointer rounded-2xl border px-5 py-2 text-base font-bold transition ${active
                    ? "text-white"
                    : "border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:border-[var(--accent)]"
                    }`}
                  style={
                    active
                      ? {
                        backgroundColor: "var(--accent)",
                        borderColor: "var(--accent)",
                      }
                      : undefined
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setKeepAwakeEnabled((prev) => !prev)}
              aria-pressed={keepAwakeEnabled}
              className={`min-h-12 cursor-pointer rounded-2xl border px-5 py-2.5 text-base font-semibold transition ${keepAwakeEnabled
                ? "text-white"
                : "border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:border-[var(--accent)]"
                }`}
              style={
                keepAwakeEnabled
                  ? {
                    backgroundColor: "var(--accent)",
                    borderColor: "var(--accent)",
                  }
                  : undefined
              }
            >
              {keepAwakeEnabled
                ? `${copy.keepScreenAwakeOn}${wakeLockActive ? "" : ""}`
                : copy.keepScreenAwakeOff}
            </button>

            <button
              type="button"
              onClick={handleToggleDefaultStartup}
              aria-pressed={isDefaultStartup}
              className={`min-h-12 cursor-pointer rounded-2xl border px-5 py-2.5 text-base font-semibold transition ${isDefaultStartup
                ? "text-white"
                : "border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:border-[var(--accent)]"
                }`}
              style={
                isDefaultStartup
                  ? {
                    backgroundColor: "var(--accent)",
                    borderColor: "var(--accent)",
                  }
                  : undefined
              }
            >
              {isDefaultStartup ? copy.defaultStartupOn : copy.defaultStartupOff}
            </button>
          </div>
        </div>

        <p className="text-base leading-relaxed text-[var(--text-muted)]">
          {copy.keepScreenAwakeHint} {copy.defaultStartupHint}
        </p>
      </div>

      {/* Automatic Caregiver-Scheduled Check-in Cards (Calm Theme Palette, Large Buttons) */}
      {dueCheckins.map((sched) => (
        <div
          key={sched.id}
          role="region"
          aria-label="Scheduled Care Check-in"
          className="flex flex-col gap-4 rounded-3xl border border-[var(--border)] p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6"
          style={{
            backgroundColor: "color-mix(in srgb, var(--accent) 12%, var(--surface))",
          }}
        >
          <div>
            <p className="text-base font-bold text-[var(--text-muted)]">
              {copy.checkinBannerTag(sched.set_by_name, sched.scheduled_time)}
            </p>
            <p className="mt-1 text-xl font-extrabold text-[var(--text)] sm:text-2xl">
              {copy.checkinQuestion(sched.label)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={checkinBusyId === sched.id}
              onClick={() => void handleAnswerCheckIn(sched, "good")}
              className="min-h-[56px] cursor-pointer rounded-2xl px-6 py-3 text-lg font-extrabold text-white transition hover:opacity-95 disabled:opacity-50"
              style={{ backgroundColor: "var(--accent)" }}
            >
              {copy.iamGood}
            </button>
            <button
              type="button"
              disabled={checkinBusyId === sched.id}
              onClick={() => void handleAnswerCheckIn(sched, "needs_help")}
              className="min-h-[56px] cursor-pointer rounded-2xl border border-[var(--border)] bg-[var(--bg)] px-6 py-3 text-lg font-extrabold text-[var(--text)] transition hover:border-[var(--accent)] disabled:opacity-50"
            >
              {copy.needHelp}
            </button>
          </div>
        </div>
      ))}

      {/* Live Unread Notifications */}
      {unreadNotifications.length > 0 && (
        <div className="space-y-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)]/95 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-base font-bold text-[var(--text)] sm:text-lg">
              {copy.notificationsTitle}
            </span>
            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              className="min-h-10 cursor-pointer rounded-2xl px-4 py-1.5 text-base font-semibold text-white"
              style={{ backgroundColor: "var(--accent)" }}
            >
              {copy.markAllRead}
            </button>
          </div>
          <ul className="space-y-2.5">
            {unreadNotifications.slice(0, 4).map((notif) => (
              <li
                key={notif.id}
                className={`rounded-2xl px-4 py-3 text-base sm:text-lg ${notif.kind === "sos" || notif.kind === "checkin_alert"
                  ? "border-2 border-red-500/60 bg-red-950/40 font-bold text-white"
                  : "border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
                  }`}
              >
                {notif.message}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
