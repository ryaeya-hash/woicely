/** Browser timezone detection, live local clock formatting, and varied time-aware greetings. */

export interface LocalTimeContext {
  timeZone: string;
  shortZone: string;
  formattedTime: string;
  hour24: number;
  period: "morning" | "afternoon" | "evening" | "night";
}

export function getLocalTimeContext(now: Date = new Date()): LocalTimeContext {
  let timeZone = "UTC";
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    timeZone = "UTC";
  }

  let formattedTime = now.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
  let shortZone = "";
  let hour24 = now.getHours();

  try {
    formattedTime = new Intl.DateTimeFormat(undefined, {
      timeZone,
      hour: "numeric",
      minute: "2-digit",
    }).format(now);

    const tzParts = new Intl.DateTimeFormat(undefined, {
      timeZone,
      timeZoneName: "short",
    }).formatToParts(now);
    shortZone = tzParts.find((part) => part.type === "timeZoneName")?.value ?? "";

    const hourStr = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      hour12: false,
    }).format(now);
    const parsedHour = Number.parseInt(hourStr, 10);
    if (!Number.isNaN(parsedHour)) {
      hour24 = parsedHour % 24;
    }
  } catch {
    // Keep browser defaults when Intl timeZone options fail
  }

  let period: LocalTimeContext["period"] = "night";
  if (hour24 >= 5 && hour24 < 12) {
    period = "morning";
  } else if (hour24 >= 12 && hour24 < 17) {
    period = "afternoon";
  } else if (hour24 >= 17 && hour24 < 22) {
    period = "evening";
  }

  return { timeZone, shortZone, formattedTime, hour24, period };
}

function getFirstName(fullName?: string): string {
  const cleaned = (fullName ?? "").trim();
  if (!cleaned) {
    return "there";
  }
  return cleaned.split(/\s+/)[0] || cleaned;
}

const GREETING_TEMPLATES: Record<LocalTimeContext["period"], string[]> = {
  morning: [
    "Good morning, {name} — what's first on your radar?",
    "Morning, {name}. Ask a question, save a note, or pick an assistant.",
    "Fresh start, {name} — what are we building or sorting out today?",
    "Rise and shine, {name}! Ready whenever you want to dive in.",
  ],
  afternoon: [
    "Good afternoon, {name} — what's on your mind right now?",
    "Afternoon, {name}. Ask anything, jot a quick note, or jump to a specialist.",
    "Hey {name}, how can we keep your afternoon moving smoothly?",
    "Welcome back, {name} — what would you like to explore next?",
  ],
  evening: [
    "Good evening, {name} — wrapping up the day or starting something new?",
    "Evening, {name}. Ask for quick answers, save a note, or translate on the fly.",
    "Hey {name}, what should we tackle together this evening?",
    "Unwinding or brainstorming, {name}? I'm right here.",
  ],
  night: [
    "Late-night flow, {name}? Tell me what you're working on.",
    "Working past dark, {name}? Ask anything or capture a quick note.",
    "Hey {name} — midnight ideas, quick answers, or to-dos, I've got you.",
    "Quiet hours, {name}. Where should we pick up?",
  ],
};

const POSSIBILITY_LINES: string[] = [
  "Get instant answers, save personal notes with one tap, brainstorm ideas, or switch into structured voice notes, live translation, and shop udhaar.",
  "Ask everyday questions, recall saved notes, practice explanations, or hand off tasks to a specialized assistant below.",
  "Brainstorm, summarize, save reminders, translate languages, or manage shop billing — everything starts from one hub.",
];

export function pickDynamicHomeCopy(
  userName: string | undefined,
  period: LocalTimeContext["period"],
  variantSeed: number,
): { headline: string; subtitle: string } {
  const firstName = getFirstName(userName);
  const pool = GREETING_TEMPLATES[period];
  const headline = pool[Math.abs(variantSeed) % pool.length].replace(
    "{name}",
    firstName,
  );
  const subtitle =
    POSSIBILITY_LINES[Math.abs(variantSeed) % POSSIBILITY_LINES.length];
  return { headline, subtitle };
}
