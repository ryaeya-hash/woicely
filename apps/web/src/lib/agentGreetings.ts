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
    (name) => `Hi ${name}, what do you want to translate today?`,
    (name) => `Hey ${name}, speak any phrase and tell me the target language!`,
    (name) => `Welcome back, ${name}! Which languages are we translating now?`,
    (name) => `Hi ${name}, ready for English, Kannada, Hindi, or Marathi translation!`,
  ],
  echo: [
    (name) => `Hi ${name}, what would you like to do today?`,
    (name) => `Hey ${name}! Ask me anything, or tell me which assistant to open.`,
    (name) => `Welcome back, ${name}! Tell me a task, translation, or reminder by voice.`,
    (name) => `Hi ${name}, ready when you are — where shall we start?`,
  ],
  nesta: [
    (name) => `Hello ${name}, I am Nesta. How are you feeling right now?`,
    (name) => `Hi ${name}, lovely to hear your voice. Have you had water or medicines yet?`,
    (name) => `Good to see you, ${name}. Tell me how your day is going.`,
    (name) => `Hello ${name}, I am right here with you. Would you like to do a quick check-in?`,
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
