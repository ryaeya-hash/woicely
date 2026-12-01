import type { VoiceLangCode } from "../voice";

const greetingCounters: Record<string, number> = {};

/**
 * Advance and return a rotating index per agent id so switching back to an
 * assistant produces a fresh conversational greeting each time.
 */
export function nextGreetingSeed(agentId: string): number {
  const current = greetingCounters[agentId] ?? 0;
  greetingCounters[agentId] = current + 1;
  return current;
}

/** Reset rotating greeting counters (primarily for deterministic unit tests). */
export function resetGreetingCounters(): void {
  for (const key of Object.keys(greetingCounters)) {
    delete greetingCounters[key];
  }
}

type GreetingTemplate = (name: string) => string;

const AGENT_GREETING_POOLS: Record<string, readonly GreetingTemplate[]> = {
  translator: [
    (name) => `Hi ${name}, I'm Fluencia. What do you want to translate today?`,
    (name) => `Hey ${name}, Fluencia here — speak any phrase and tell me the language!`,
    (name) => `Welcome back, ${name}! I'm Fluencia. Which languages are we translating?`,
    (name) => `Hi ${name}, I'm Fluencia — ready for English, Kannada, Hindi, or Marathi!`,
  ],
  echo: [
    (name) => `Hi ${name}, I'm Woicly. How can I help you today?`,
    (name) => `Hey ${name}! Ask me anything or tell me which assistant to open.`,
    (name) => `Welcome back, ${name}! Tell me a task, note, or translation by voice.`,
    (name) => `Hi ${name}, Woicly is ready — what would you like to do?`,
  ],
  todo: [
    (name) => `Hi ${name}, I'm Ticksy. What would you like to add to your list today?`,
    (name) => `Hey ${name}! Ticksy is listening — just say your tasks and I'll check them in.`,
    (name) => `Welcome back, ${name}! Tell Ticksy anything you need to get done today.`,
    (name) => `Hi ${name}, I'm Ticksy — speak a quick task like buy milk today!`,
  ],
  notebloom: [
    (name) => `Hi ${name}, I'm NoteBloom. What would you like to write down?`,
    (name) => `Hey ${name}! NoteBloom is ready — speak your thoughts and I'll organize them.`,
    (name) => `Welcome back, ${name}! Tell NoteBloom what you want to capture today.`,
    (name) => `Hi ${name}, I'm NoteBloom — ready whenever you want to start your notes!`,
  ],
  nesta: [
    (name) => `Hello ${name}, I'm Nesta. How are you feeling today?`,
    (name) => `Hi ${name}, Nesta here — lovely to hear you. Have you had water or medicines?`,
    (name) => `Good to see you, ${name}. I'm Nesta — tell me how your day is going.`,
    (name) => `Hello ${name}, I'm Nesta, right here with you for a quick check-in.`,
  ],
};

/**
 * Pick an agent-appropriate conversational greeting tailored to the assistant's
 * purpose, rotating across templates using `seed`.
 */
export function pickAgentGreeting(
  agentId: string,
  firstName: string | null,
  agentName?: string,
  lang?: VoiceLangCode,
  seed = 0,
): string {
  const who = firstName?.trim() || "there";

  if (agentId === "translator" && lang === "kn") {
    const knPool = [
      `ನಮಸ್ಕಾರ ${who}, ನೀವು ಇಂದು ಏನನ್ನು ಅನುವಾದಿಸಲು ಬಯಸುತ್ತೀರಿ?`,
      `ಹಲೋ ${who}, ಯಾವ ಭಾಷೆಗೆ ಅನುವಾದ ಮಾಡಬೇಕು ಹೇಳಿ!`,
    ];
    return knPool[Math.abs(seed) % knPool.length];
  }

  const pool = AGENT_GREETING_POOLS[agentId];
  if (pool && pool.length > 0) {
    const fn = pool[Math.abs(seed) % pool.length];
    return fn(who);
  }

  const fallbackName = agentName?.trim() || "this assistant";
  const genericPool: readonly GreetingTemplate[] = [
    (name) => `Hi ${name}, how can ${fallbackName} help you today?`,
    (name) => `Hey ${name}, ready whenever you want to get started!`,
    (name) => `Welcome back, ${name}! What would you like ${fallbackName} to do?`,
  ];
  return genericPool[Math.abs(seed) % genericPool.length](who);
}
