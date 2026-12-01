import type { VoiceLangCode } from "../voice";

export type VoiceCommandAction =
  | {
      type: "open_agent";
      agentId: string;
      sourceLang?: VoiceLangCode;
      targetLang?: VoiceLangCode;
      customTargetName?: string;
      forwardText?: string;
      spokenConfirmation: string;
    }
  | {
      type: "open_home";
      spokenConfirmation: string;
    }
  | {
      type: "set_theme";
      mode: "light" | "dark";
      spokenConfirmation: string;
    };

export interface PendingAgentHandoff {
  targetAgentId: string;
  sourceLang?: VoiceLangCode;
  targetLang?: VoiceLangCode;
  customTargetName?: string;
  forwardText?: string;
  issuedAt: number;
}

const KNOWN_LANG_MAP: Record<string, VoiceLangCode> = {
  english: "en",
  en: "en",
  kannada: "kn",
  kanada: "kn",
  kn: "kn",
  hindi: "hi",
  hi: "hi",
  hinglish: "hinglish",
  marathi: "mr",
  maratha: "mr",
  mr: "mr",
};

const NAV_VERBS =
  "(?:take(?:\\s+me)?|bring(?:\\s+me)?|move(?:\\s+me)?|send(?:\\s+me)?|navigate(?:\\s+me)?|redirect(?:\\s+me)?|return(?:\\s+me)?|head|switch|go|open|show|use|talk|speak)";

function resolveLangKeyword(raw?: string): {
  lang?: VoiceLangCode;
  customName?: string;
} {
  if (!raw) return {};
  const cleaned = raw.trim().toLowerCase();
  if (cleaned in KNOWN_LANG_MAP) {
    return { lang: KNOWN_LANG_MAP[cleaned] };
  }
  const capitalized =
    cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  return { customName: capitalized };
}

function stripPoliteAndWakePrefixes(input: string): string {
  let prev = "";
  let cur = input.trim();
  while (cur !== prev) {
    prev = cur;
    cur = cur
      .replace(
        /^(?:(?:hi|hello|hey|ok|okay|please)\s+)?(?:echo|woicely|woicly|assistant|ticksy|ticky|fluencia|nesta|notebloom)[,:\s]+/i,
        "",
      )
      .replace(
        /^(?:can\s+you|could\s+you|would\s+you|please|i\s+(?:want|wanted|need|would\s+like)\s+(?:you\s+)?to)\s+/i,
        "",
      )
      .trim();
  }
  return cur;
}

/**
 * Parse natural spoken or typed commands into global navigation, theme, or
 * cross-agent translation handoff actions. Returns `null` for ordinary chat/tasks.
 */
export function parseGlobalVoiceCommand(
  rawText: string,
  currentAgentId?: string,
): VoiceCommandAction | null {
  const original = rawText.trim();
  if (!original) return null;

  const stripped = stripPoliteAndWakePrefixes(original);

  // 1. Theme commands ("day mode", "switch to light mode", "dark mode")
  if (
    /^(?:switch\s+to\s+|turn\s+on\s+|enable\s+|use\s+)?(?:day|light)(?:\s+mode|\s+theme)?[?.!]*$/i.test(
      stripped,
    )
  ) {
    return {
      type: "set_theme",
      mode: "light",
      spokenConfirmation: "Switched to day mode.",
    };
  }

  if (
    /^(?:switch\s+to\s+|turn\s+on\s+|enable\s+|use\s+)?(?:dark|night)(?:\s+mode|\s+theme)?[?.!]*$/i.test(
      stripped,
    )
  ) {
    return {
      type: "set_theme",
      mode: "dark",
      spokenConfirmation: "Switched to dark mode.",
    };
  }

  // 2. Home / Woicly hub navigation ("Ticksy move to Woicly", "take me home", etc.)
  const homeNavRe = new RegExp(
    `^${NAV_VERBS}(?:\\s+back)?(?:\\s+to)?(?:\\s+the)?\\s+(?:woicely|woicly|echo|home|hub|dashboard|main\\s+page|main\\s+screen)(?:\\s+(?:home|page|screen))?[?.!]*$`,
    "i",
  );
  if (currentAgentId !== "home" && homeNavRe.test(stripped)) {
    return {
      type: "open_home",
      spokenConfirmation: "Opening Woicly Home.",
    };
  }

  // 3. Cross-agent or Fluencia translation command
  const translateIntentRe =
    /^(?:(?:open|switch\s+to|move\s+to|go\s+to)\s+(?:fluencia|translator)(?:\s+and)?\s+)?(?:translate|convert)\s+(?:from\s+(english|kannada|kanada|hindi|marathi|maratha|hinglish)\s+)?["']?(.+?)["']?\s+(?:to|into|in)\s+([a-zA-Z]+)[?.!]*$/i;
  const tMatch = stripped.match(translateIntentRe);
  if (tMatch) {
    const srcInfo = resolveLangKeyword(tMatch[1]);
    const phrase = tMatch[2]?.trim();
    const tgtInfo = resolveLangKeyword(tMatch[3]);
    if (phrase) {
      return {
        type: "open_agent",
        agentId: "translator",
        sourceLang: srcInfo.lang,
        targetLang: tgtInfo.lang,
        customTargetName: tgtInfo.customName,
        forwardText: phrase,
        spokenConfirmation:
          currentAgentId === "translator"
            ? ""
            : `Opening Fluencia to translate into ${tgtInfo.customName ?? tMatch[3]}.`,
      };
    }
  }

  const howToSayMatch = stripped.match(
    /^(?:tell\s+me\s+)?how\s+(?:do\s+(?:i|you)\s+|to\s+)say\s+["']?(.+?)["']?\s+(?:in|into|to)\s+([a-zA-Z]+)[?.!]*$/i,
  );
  if (howToSayMatch) {
    const phrase = howToSayMatch[1]?.trim();
    const tgtInfo = resolveLangKeyword(howToSayMatch[2]);
    if (phrase) {
      return {
        type: "open_agent",
        agentId: "translator",
        targetLang: tgtInfo.lang,
        customTargetName: tgtInfo.customName,
        forwardText: phrase,
        spokenConfirmation:
          currentAgentId === "translator"
            ? ""
            : `Opening Fluencia to translate into ${tgtInfo.customName ?? howToSayMatch[2]}.`,
      };
    }
  }

  // Direct "move to / open / go to Fluencia"
  const openFluenciaMatch = stripped.match(
    new RegExp(
      `^${NAV_VERBS}(?:\\s+to)?\\s+(?:fluencia|fluentia|translator)(?:[,:\\s]+(?:and\\s+)?(.+))?$`,
      "i",
    ),
  );
  if (openFluenciaMatch) {
    const rest = openFluenciaMatch[1]?.trim();
    const langOnly = rest?.match(/^(?:in|to)\s+([a-zA-Z]+)[?.!]*$/i);
    const tgtInfo = langOnly ? resolveLangKeyword(langOnly[1]) : {};
    return {
      type: "open_agent",
      agentId: "translator",
      targetLang: tgtInfo.lang,
      customTargetName: tgtInfo.customName,
      forwardText: langOnly ? undefined : rest,
      spokenConfirmation: "Opening Fluencia.",
    };
  }

  // 4. Open Nesta / elderly care
  const openNestaMatch = stripped.match(
    new RegExp(
      `^${NAV_VERBS}(?:\\s+to)?\\s+(?:nesta|elderly\\s*care|care\\s*companion)(?:[,:\\s]+(?:and\\s+)?(.+))?$`,
      "i",
    ),
  );
  if (openNestaMatch) {
    const rest = openNestaMatch[1]?.trim();
    return {
      type: "open_agent",
      agentId: "nesta",
      forwardText: rest,
      spokenConfirmation: "Opening Nesta.",
    };
  }

  if (
    currentAgentId !== "nesta" &&
    /^(?:do\s+my\s+check[\s-]?in|start\s+(?:my\s+)?check[\s-]?in|alert\s+my\s+caregiver|call\s+my\s+caregiver)[?.!]*$/i.test(
      stripped,
    )
  ) {
    return {
      type: "open_agent",
      agentId: "nesta",
      forwardText: stripped,
      spokenConfirmation: "Opening Nesta.",
    };
  }

  // 5. Open Ticksy / To-Do List ("I need to see my todo list today", "move to Ticksy")
  const openTicksyMatch = stripped.match(
    /^(?:open|switch\s+to|move(?:\s+me)?\s+to|go\s+to|take(?:\s+me)?\s+to|use|show(?:\s+me)?|see|check|view|talk\s+to|speak\s+to|what(?:'s| is)\s+on)\s+(?:my\s+)?(?:ticksy|ticky|to[\s-]?do(?:\s+list)?|checklist|tasks?|my\s+list)(?:\s+today)?(?:[,:\s]+(?:and\s+)?(.+))?[?.!]*$/i,
  );
  if (openTicksyMatch && currentAgentId !== "todo") {
    const rest = openTicksyMatch[1]?.trim();
    const cleanedRest =
      rest && !/^(?:today|for\s+today|right\s+now)$/i.test(rest)
        ? rest
        : undefined;
    return {
      type: "open_agent",
      agentId: "todo",
      forwardText: cleanedRest,
      spokenConfirmation: "Opening Ticksy.",
    };
  }

  const addTodoDirectMatch = stripped.match(
    /^(?:add|put|save)\s+(.+?)\s+(?:to|on|in)\s+(?:my\s+)?(?:ticksy|ticky|to[\s-]?do(?:\s+list)?|checklist|list)[?.!]*$/i,
  );
  if (addTodoDirectMatch?.[1] && currentAgentId !== "todo") {
    return {
      type: "open_agent",
      agentId: "todo",
      forwardText: addTodoDirectMatch[1].trim(),
      spokenConfirmation: "Opening Ticksy.",
    };
  }

  // 6. Open NoteBloom
  const openNoteBloomMatch = stripped.match(
    new RegExp(
      `^${NAV_VERBS}(?:\\s+to)?\\s+(?:notebloom|note\\s*bloom|notebook|notes\\s*app)(?:[,:\\s]+(?:and\\s+)?(.+))?[?.!]*$`,
      "i",
    ),
  );
  if (openNoteBloomMatch) {
    return {
      type: "open_agent",
      agentId: "notebloom",
      forwardText: openNoteBloomMatch[1]?.trim(),
      spokenConfirmation: "Opening NoteBloom.",
    };
  }

  return null;
}
