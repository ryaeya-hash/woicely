export type FormalitySetting = "auto" | "formal" | "informal";
export type WritingStyle = "standard" | "simple" | "business" | "academic" | "casual";
export type ToneSetting = "neutral" | "enthusiastic" | "friendly" | "confident" | "diplomatic";

export interface GlossaryEntry {
  id: string;
  sourceTerm: string;
  targetTerm: string;
  caseSensitive?: boolean;
  enabled: boolean;
}

export interface TranslationMemoryEntry {
  id: string;
  sourceText: string;
  targetText: string;
  sourceLang: string;
  targetLang: string;
  approvedAt: string;
}

export interface StyleProfile {
  id: string;
  name: string;
  description: string;
  formality: FormalitySetting;
  writingStyle: WritingStyle;
  tone: ToneSetting;
  styleRules: string[];
}

export interface FluenciaCustomizationState {
  formality: FormalitySetting;
  writingStyle: WritingStyle;
  tone: ToneSetting;
  styleRules: string[];
  activeProfileId: string;
  profiles: StyleProfile[];
  glossary: GlossaryEntry[];
  translationMemory: TranslationMemoryEntry[];
}

export interface DiffToken {
  kind: "same" | "add" | "del";
  text: string;
}

export interface ExpertSegment {
  id: string;
  source: string;
  target: string;
  approved: boolean;
}

export const BUILTIN_STYLE_RULES = [
  "Keep brand names, product names, and numbers untouched",
  "Prefer active voice and clear verbs",
  "Preserve line breaks and list formatting",
  "Avoid regional slang in global output",
] as const;

export const DEFAULT_STYLE_PROFILES: StyleProfile[] = [
  {
    id: "personal",
    name: "Personal Everyday",
    description: "Natural, clear everyday translations with balanced phrasing.",
    formality: "auto",
    writingStyle: "standard",
    tone: "friendly",
    styleRules: ["Keep brand names, product names, and numbers untouched"],
  },
  {
    id: "business",
    name: "Business & Client",
    description: "Polite, crisp executive wording for emails and proposals.",
    formality: "formal",
    writingStyle: "business",
    tone: "confident",
    styleRules: [
      "Keep brand names, product names, and numbers untouched",
      "Prefer active voice and clear verbs",
      "Avoid regional slang in global output",
    ],
  },
  {
    id: "academic",
    name: "Academic Research",
    description: "Structured, formal terminology suited for papers and essays.",
    formality: "formal",
    writingStyle: "academic",
    tone: "diplomatic",
    styleRules: [
      "Keep brand names, product names, and numbers untouched",
      "Avoid regional slang in global output",
    ],
  },
  {
    id: "support",
    name: "Warm Support",
    description: "Clear, welcoming wording for customer help and tutorials.",
    formality: "informal",
    writingStyle: "simple",
    tone: "enthusiastic",
    styleRules: [
      "Prefer active voice and clear verbs",
      "Preserve line breaks and list formatting",
    ],
  },
];

const CUSTOMIZATION_STORAGE_KEY = "woicely.fluencia.customization.v1";

export function loadFluenciaCustomization(): FluenciaCustomizationState {
  const fallback: FluenciaCustomizationState = {
    formality: "auto",
    writingStyle: "standard",
    tone: "neutral",
    styleRules: ["Keep brand names, product names, and numbers untouched"],
    activeProfileId: "personal",
    profiles: [...DEFAULT_STYLE_PROFILES],
    glossary: [],
    translationMemory: [],
  };
  try {
    const raw = window.localStorage.getItem(CUSTOMIZATION_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<FluenciaCustomizationState>;
    return {
      formality: parsed.formality ?? "auto",
      writingStyle: parsed.writingStyle ?? "standard",
      tone: parsed.tone ?? "neutral",
      styleRules: Array.isArray(parsed.styleRules) ? parsed.styleRules : fallback.styleRules,
      activeProfileId: parsed.activeProfileId ?? "personal",
      profiles:
        Array.isArray(parsed.profiles) && parsed.profiles.length > 0
          ? parsed.profiles
          : fallback.profiles,
      glossary: Array.isArray(parsed.glossary) ? parsed.glossary : [],
      translationMemory: Array.isArray(parsed.translationMemory)
        ? parsed.translationMemory
        : [],
    };
  } catch {
    return fallback;
  }
}

export function saveFluenciaCustomization(state: FluenciaCustomizationState): void {
  try {
    window.localStorage.setItem(CUSTOMIZATION_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore private mode / quota limits.
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Enforce active Glossary entries directly inside text (both online & offline).
 */
export function applyGlossaryTerms(
  sourceText: string,
  targetText: string,
  glossary: GlossaryEntry[],
): string {
  let updated = targetText;
  for (const entry of glossary) {
    if (!entry.enabled || !entry.sourceTerm.trim() || !entry.targetTerm.trim()) continue;
    const flags = entry.caseSensitive ? "g" : "gi";
    const sourcePresent = new RegExp(`\\b${escapeRegExp(entry.sourceTerm.trim())}\\b`, flags).test(
      sourceText,
    );
    if (sourcePresent) {
      updated = updated.replace(
        new RegExp(`\\b${escapeRegExp(entry.sourceTerm.trim())}\\b`, flags),
        entry.targetTerm.trim(),
      );
    }
  }
  return updated;
}

export function findTranslationMemoryMatch(
  sourceText: string,
  sourceLang: string,
  targetLang: string,
  memory: TranslationMemoryEntry[],
): TranslationMemoryEntry | null {
  const needle = sourceText.trim().toLowerCase();
  if (!needle) return null;
  const exact = memory.find(
    (item) =>
      item.targetLang === targetLang &&
      (sourceLang === "auto" || item.sourceLang === sourceLang || item.sourceLang === "auto") &&
      item.sourceText.trim().toLowerCase() === needle,
  );
  return exact ?? null;
}

/**
 * Deterministic offline DeepL Write-style grammar, spelling, punctuation, and clarity polish.
 */
export function localDeepLWritePolish(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";

  const typoFixes: Array<[RegExp, string]> = [
    [/\bteh\b/gi, "the"],
    [/\brecieve\b/gi, "receive"],
    [/\bseperat(e|ed|ing|ion)\b/gi, "separat$1"],
    [/\bdefinately\b/gi, "definitely"],
    [/\boccured\b/gi, "occurred"],
    [/\buntill\b/gi, "until"],
    [/\balot\b/gi, "a lot"],
    [/\bi\b/g, "I"],
    [/\bim\b/gi, "I'm"],
    [/\bdont\b/gi, "don't"],
    [/\bcant\b/gi, "can't"],
    [/\bwont\b/gi, "won't"],
    [/\bdidnt\b/gi, "didn't"],
    [/\bdoesnt\b/gi, "doesn't"],
    [/\bisnt\b/gi, "isn't"],
    [/\bshould of\b/gi, "should have"],
    [/\bcould of\b/gi, "could have"],
    [/\bwould of\b/gi, "would have"],
  ];

  let cleaned = trimmed.replace(/[ \t]{2,}/g, " ");
  for (const [pattern, replacement] of typoFixes) {
    cleaned = cleaned.replace(pattern, replacement);
  }
  cleaned = cleaned
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([,;:])([^\s])/g, "$1 $2");

  const sentences = cleaned.split(/(?<=[.!?])\s+|\n+/);
  const formatted = sentences
    .map((sentence) => {
      const s = sentence.trim();
      if (!s) return "";
      const cap = s.charAt(0).toUpperCase() + s.slice(1);
      return /[.!?।]$/.test(cap) ? cap : `${cap}.`;
    })
    .filter(Boolean)
    .join(" ");

  return formatted;
}

/**
 * Apply formality, style, and tone adjustments cleanly offline when no LLM call is available.
 */
export function applyStyleAndToneLocally(
  text: string,
  config: Pick<FluenciaCustomizationState, "formality" | "writingStyle" | "tone">,
): string {
  let out = text.trim();
  if (!out) return "";

  if (config.formality === "formal") {
    out = out
      .replace(/\bcan't\b/gi, "cannot")
      .replace(/\bwon't\b/gi, "will not")
      .replace(/\bdon't\b/gi, "do not")
      .replace(/\bdidn't\b/gi, "did not")
      .replace(/\bI'm\b/g, "I am")
      .replace(/\byou're\b/gi, "you are")
      .replace(/\bhi\b/gi, "Hello")
      .replace(/\bthanks\b/gi, "Thank you");
  } else if (config.formality === "informal" || config.writingStyle === "casual") {
    out = out
      .replace(/\bcannot\b/gi, "can't")
      .replace(/\bdo not\b/gi, "don't")
      .replace(/\bwill not\b/gi, "won't")
      .replace(/\bHello,\s*/g, "Hey, ");
  }

  if (config.writingStyle === "simple") {
    out = out
      .replace(/\butilize\b/gi, "use")
      .replace(/\bcommence\b/gi, "start")
      .replace(/\bterminate\b/gi, "end")
      .replace(/\bapproximately\b/gi, "about")
      .replace(/\bin order to\b/gi, "to")
      .replace(/\bat this point in time\b/gi, "now");
  } else if (config.writingStyle === "business") {
    out = out
      .replace(/\bneed to\b/gi, "must")
      .replace(/\bget back to\b/gi, "follow up with")
      .replace(/\bfix\b/gi, "resolve");
  } else if (config.writingStyle === "academic") {
    out = out
      .replace(/\bshow\b/gi, "demonstrate")
      .replace(/\bfind out\b/gi, "determine")
      .replace(/\bbig\b/gi, "substantial")
      .replace(/\ba lot of\b/gi, "considerable");
  }

  if (config.tone === "enthusiastic") {
    out = out.replace(/\.$/, "!");
  } else if (config.tone === "diplomatic" && !/^(?:please|kindly|perhaps)/i.test(out)) {
    if (/\b(?:send|check|update|review|confirm)\b/i.test(out)) {
      out = `Could you please ${out.charAt(0).toLowerCase()}${out.slice(1)}`;
      out = out.replace(/\.$/, "?");
    }
  }

  return out;
}

export function localRephraseVariants(text: string): string[] {
  const polished = localDeepLWritePolish(text);
  if (!polished) return [];
  const variants = new Set<string>();
  variants.add(polished);
  variants.add(
    applyStyleAndToneLocally(polished, {
      formality: "formal",
      writingStyle: "business",
      tone: "confident",
    }),
  );
  variants.add(
    applyStyleAndToneLocally(polished, {
      formality: "informal",
      writingStyle: "simple",
      tone: "friendly",
    }),
  );
  variants.add(
    applyStyleAndToneLocally(polished, {
      formality: "formal",
      writingStyle: "academic",
      tone: "diplomatic",
    }),
  );
  if (variants.size < 2) {
    if (/^please\s+/i.test(polished)) {
      variants.add(polished.replace(/^please\s+/i, "Kindly ").replace(/\.$/, "."));
      const body = polished.replace(/^please\s+/i, "");
      variants.add(`Could you ${body.charAt(0).toLowerCase()}${body.slice(1).replace(/\.$/, "?")}`);
    } else {
      variants.add(`Kindly note: ${polished}`);
      variants.add(`In short, ${polished.charAt(0).toLowerCase()}${polished.slice(1)}`);
    }
  }
  return [...variants].filter(Boolean);
}

export function localShortenText(text: string): string {
  const base = text.trim();
  if (!base) return "";
  let shorter = base
    .replace(/\b(?:actually|basically|essentially|literally|really|very|quite|in fact|just|simply|kind of|sort of|in order to)\b/gi, (match) =>
      match.toLowerCase() === "in order to" ? "to" : "",
    )
    .replace(/\b(?:due to the fact that|because of the fact that)\b/gi, "because")
    .replace(/\b(?:at the present time|at this point in time)\b/gi, "now")
    .replace(/\b(?:for the purpose of)\b/gi, "for")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();

  const sentences = shorter.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (sentences.length > 2) {
    shorter = `${sentences[0]} ${sentences[sentences.length - 1]}`;
  }
  return shorter || base;
}

export function localAlternativeSuggestions(text: string): string[] {
  const clean = text.trim();
  if (!clean) return [];
  const base = localDeepLWritePolish(clean);
  const candidates = [
    base,
    applyStyleAndToneLocally(base, { formality: "formal", writingStyle: "business", tone: "confident" }),
    applyStyleAndToneLocally(base, { formality: "informal", writingStyle: "casual", tone: "friendly" }),
    localShortenText(base),
  ];
  return [...new Set(candidates.filter(Boolean))];
}

/**
 * Word-level Myers/LCS diff for Track Changes view.
 */
export function computeTrackChangesDiff(originalText: string, editedText: string): DiffToken[] {
  const a = originalText.trim() ? originalText.trim().split(/(\s+)/) : [];
  const b = editedText.trim() ? editedText.trim().split(/(\s+)/) : [];
  const m = a.length;
  const n = b.length;

  const dp: number[][] = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      dp[i][j] =
        a[i] === b[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const tokens: DiffToken[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      tokens.push({ kind: "same", text: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      tokens.push({ kind: "del", text: a[i] });
      i += 1;
    } else {
      tokens.push({ kind: "add", text: b[j] });
      j += 1;
    }
  }
  while (i < m) {
    tokens.push({ kind: "del", text: a[i] });
    i += 1;
  }
  while (j < n) {
    tokens.push({ kind: "add", text: b[j] });
    j += 1;
  }
  return tokens;
}

export function buildExpertSegments(sourceText: string, targetText: string): ExpertSegment[] {
  const srcParts = sourceText.split(/(?<=[.!?।])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  const tgtParts = targetText.split(/(?<=[.!?।])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  const count = Math.max(srcParts.length, tgtParts.length, 1);
  const segments: ExpertSegment[] = [];
  for (let idx = 0; idx < count; idx += 1) {
    segments.push({
      id: `seg-${idx}`,
      source: srcParts[idx] ?? "",
      target: tgtParts[idx] ?? "",
      approved: false,
    });
  }
  return segments;
}
