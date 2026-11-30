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

function stripWakePrefix(input: string): string {
  return input
    .trim()
    .replace(
      /^(?:(?:hi|hello|hey|ok|okay)\s+)?(?:echo|woicely|woicly|assistant)[,:\s]+/i,
      "",
    )
    .trim();
}

/**
 * Parse natural spoken or typed commands into global navigation, theme, or
 * cross-agent translation handoff actions. Returns `null` for ordinary chat.
 */
export function parseGlobalVoiceCommand(
  rawText: string,
  currentAgentId?: string,
): VoiceCommandAction | null {
  const original = rawText.trim();
  if (!original) return null;

  const stripped = stripWakePrefix(original);

  // 1. Theme commands ("day mode", "switch to light mode", "dark mode")
  if (
    /^(?:please\s+)?(?:switch\s+to\s+|turn\s+on\s+|enable\s+|use\s+)?(?:day|light)(?:\s+mode|\s+theme)?[?.!]*$/i.test(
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
    /^(?:please\s+)?(?:switch\s+to\s+|turn\s+on\s+|enable\s+|use\s+)?(?:dark|night)(?:\s+mode|\s+theme)?[?.!]*$/i.test(
      stripped,
    )
  ) {
    return {
      type: "set_theme",
      mode: "dark",
      spokenConfirmation: "Switched to dark mode.",
    };
  }

  // 2. Home / Echo hub navigation
  if (
    currentAgentId !== "home" &&
    /^(?:please\s+)?(?:go\s+(?:back\s+)?(?:to\s+)?home|open\s+(?:home|echo|hub)|switch\s+to\s+(?:home|echo)|back\s+to\s+(?:home|hub))[?.!]*$/i.test(
      stripped,
    )
  ) {
    return {
      type: "open_home",
      spokenConfirmation: "Opening Woicly Home.",
    };
  }

  // 3. Cross-agent or Fluencia translation command:
  // e.g. "Hello Echo, I want to translate how are you to Kannada"
  // or "Open Fluencia and translate good morning to Hindi"
  const translateIntentRe =
    /^(?:(?:open|switch\s+to|go\s+to)\s+(?:fluencia|translator)(?:\s+and)?\s+)?(?:i\s+(?:want|wanted|wanna|would\s+like)\s+(?:you\s+)?to\s+|can\s+you\s+|please\s+)?(?:translate|convert)\s+(?:from\s+(english|kannada|kanada|hindi|marathi|maratha|hinglish)\s+)?["']?(.+?)["']?\s+(?:to|into|in)\s+([a-zA-Z]+)[?.!]*$/i;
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
    /^(?:can\s+you\s+tell\s+me\s+)?how\s+(?:do\s+(?:i|you)\s+|to\s+)say\s+["']?(.+?)["']?\s+(?:in|into|to)\s+([a-zA-Z]+)[?.!]*$/i,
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

  // Direct "Open Fluencia" / "Switch to translator [and ...]"
  const openFluenciaMatch = stripped.match(
    /^(?:please\s+)?(?:i\s+(?:want|wanted)\s+to\s+)?(?:open|switch\s+to|go\s+to|use|show|talk\s+to|speak\s+to)\s+(?:fluencia|fluentia|translator)(?:[,:\s]+(?:and\s+)?(.+))?$/i,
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
    /^(?:please\s+)?(?:i\s+(?:want|wanted)\s+to\s+)?(?:open|switch\s+to|go\s+to|use|show|talk\s+to|speak\s+to)\s+(?:nesta|elderly\s*care|care\s*companion)(?:[,:\s]+(?:and\s+)?(.+))?$/i,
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

  return null;
}
