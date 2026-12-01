export type NotepadCategory = "pastel" | "pattern" | "dark";

export type NotepadPatternId =
  | "ruled"
  | "bananas"
  | "florals"
  | "pines"
  | "leaves"
  | "custom";

export interface NotepadSelection {
  category: NotepadCategory;
  color: string;
  pattern: NotepadPatternId;
  customPatternSvgDataUrl?: string;
  customPatternLabel?: string;
}

export interface SavedGeneratedPattern {
  id: string;
  label: string;
  selection: NotepadSelection;
}

export interface ColorPreset {
  id: string;
  label: string;
  color: string;
}

export interface PatternPreset {
  id: Exclude<NotepadPatternId, "custom">;
  label: string;
  emoji: string;
  baseColor: string;
}

export interface PenInkOption {
  id: string;
  label: string;
  color: string;
}

export const PASTEL_PRESETS: readonly ColorPreset[] = [
  { id: "cream", label: "Warm Cream", color: "#FDF3D7" },
  { id: "lavender", label: "Lavender Mist", color: "#F1EAFF" },
  { id: "mint", label: "Mint Breeze", color: "#E6FAF4" },
  { id: "peach", label: "Peach Milk", color: "#FFF0E6" },
  { id: "sky", label: "Baby Sky", color: "#EAF4FF" },
  { id: "blush", label: "Rose Blush", color: "#FFEFF5" },
];

export const DARK_PRESETS: readonly ColorPreset[] = [
  { id: "midnight", label: "Midnight Ink", color: "#111827" },
  { id: "slate", label: "Deep Slate", color: "#1E293B" },
  { id: "espresso", label: "Espresso Roast", color: "#231A16" },
  { id: "forest", label: "Forest Night", color: "#0F241A" },
  { id: "plum", label: "Velvet Plum", color: "#1F132B" },
  { id: "abyss", label: "Ocean Night", color: "#0D1E2E" },
];

export const PATTERN_PRESETS: readonly PatternPreset[] = [
  { id: "ruled", label: "Classic Pad", emoji: "📝", baseColor: "#FDF3D7" },
  { id: "bananas", label: "Sunny Bananas", emoji: "🍌", baseColor: "#FFFDF3" },
  { id: "florals", label: "Spring Florals", emoji: "🌸", baseColor: "#FFF9FC" },
  { id: "pines", label: "Pine Trees", emoji: "🌲", baseColor: "#F6FBF7" },
  { id: "leaves", label: "Autumn Leaves", emoji: "🍂", baseColor: "#FFF9F2" },
];

export const PEN_INK_OPTIONS: readonly PenInkOption[] = [
  { id: "charcoal", label: "Charcoal", color: "#1E293B" },
  { id: "cobalt", label: "Cobalt Blue", color: "#2563EB" },
  { id: "teal", label: "Aqua Teal", color: "#0D9488" },
  { id: "violet", label: "Violet Ink", color: "#6D28D9" },
  { id: "berry", label: "Rose Berry", color: "#BE185D" },
  { id: "forest", label: "Pine Green", color: "#15803D" },
  { id: "chalk", label: "Chalk White", color: "#F8FAFC" },
];

function svgDataUrl(svg: string): string {
  return `url("data:image/svg+xml,${encodeURIComponent(svg.trim())}")`;
}

function buildRainbowSvg(): string {
  return svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" width="120" height="108" viewBox="0 0 120 108">
      <g opacity="0.42" fill="none" stroke-linecap="round">
        <path d="M12 42 A 22 22 0 0 1 56 42" stroke="#F87171" stroke-width="3.6"/>
        <path d="M16 42 A 18 18 0 0 1 52 42" stroke="#FB923C" stroke-width="3.4"/>
        <path d="M20 42 A 14 14 0 0 1 48 42" stroke="#FACC15" stroke-width="3.2"/>
        <path d="M24 42 A 10 10 0 0 1 44 42" stroke="#4ADE80" stroke-width="3"/>
        <path d="M28 42 A 6 6 0 0 1 40 42" stroke="#60A5FA" stroke-width="2.8"/>
        <ellipse cx="14" cy="44" rx="7" ry="4.5" fill="#FFFFFF"/>
        <ellipse cx="54" cy="44" rx="7" ry="4.5" fill="#FFFFFF"/>

        <path d="M68 92 A 20 20 0 0 1 108 92" stroke="#F87171" stroke-width="3.4"/>
        <path d="M72 92 A 16 16 0 0 1 104 92" stroke="#FB923C" stroke-width="3.2"/>
        <path d="M76 92 A 12 12 0 0 1 100 92" stroke="#FACC15" stroke-width="3"/>
        <path d="M80 92 A 8 8 0 0 1 96 92" stroke="#34D399" stroke-width="2.8"/>
        <path d="M84 92 A 4 4 0 0 1 92 92" stroke="#A78BFA" stroke-width="2.6"/>
        <ellipse cx="70" cy="94" rx="6" ry="4" fill="#FFFFFF"/>
        <ellipse cx="106" cy="94" rx="6" ry="4" fill="#FFFFFF"/>
      </g>
    </svg>
  `);
}

function buildBananaSvg(fillHex: string, strokeHex: string): string {
  return svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
      <g opacity="0.36" stroke="${strokeHex}" stroke-width="1.6" stroke-linecap="round">
        <path d="M16 30 C24 38, 36 34, 42 20 C35 28, 24 31, 16 30 Z" fill="${fillHex}"/>
        <path d="M60 18 C72 20, 80 30, 74 44 C73 34, 67 24, 60 18 Z" fill="${fillHex}"/>
        <path d="M24 72 C32 62, 46 62, 54 74 C44 68, 33 68, 24 72 Z" fill="${fillHex}"/>
        <path d="M74 62 C82 70, 78 82, 64 86 C72 79, 75 70, 74 62 Z" fill="${fillHex}"/>
      </g>
    </svg>
  `);
}

function buildTeddyBearSvg(furHex: string, earInnerHex: string): string {
  return svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" width="104" height="104" viewBox="0 0 104 104">
      <g opacity="0.34">
        <g transform="translate(26 26)">
          <circle cx="-10" cy="-10" r="6" fill="${furHex}" stroke="#78350F" stroke-width="1.3"/>
          <circle cx="10" cy="-10" r="6" fill="${furHex}" stroke="#78350F" stroke-width="1.3"/>
          <circle cx="-10" cy="-10" r="3" fill="${earInnerHex}"/>
          <circle cx="10" cy="-10" r="3" fill="${earInnerHex}"/>
          <circle cx="0" cy="0" r="13" fill="${furHex}" stroke="#78350F" stroke-width="1.4"/>
          <ellipse cx="0" cy="3" rx="6" ry="4.5" fill="${earInnerHex}"/>
          <circle cx="-4.5" cy="-3" r="1.5" fill="#1F2937"/>
          <circle cx="4.5" cy="-3" r="1.5" fill="#1F2937"/>
          <ellipse cx="0" cy="1.8" rx="2.2" ry="1.5" fill="#451A03"/>
        </g>
        <g transform="translate(76 74)">
          <circle cx="-10" cy="-10" r="6" fill="${furHex}" stroke="#78350F" stroke-width="1.3"/>
          <circle cx="10" cy="-10" r="6" fill="${furHex}" stroke="#78350F" stroke-width="1.3"/>
          <circle cx="-10" cy="-10" r="3" fill="${earInnerHex}"/>
          <circle cx="10" cy="-10" r="3" fill="${earInnerHex}"/>
          <circle cx="0" cy="0" r="13" fill="${furHex}" stroke="#78350F" stroke-width="1.4"/>
          <ellipse cx="0" cy="3" rx="6" ry="4.5" fill="${earInnerHex}"/>
          <circle cx="-4.5" cy="-3" r="1.5" fill="#1F2937"/>
          <circle cx="4.5" cy="-3" r="1.5" fill="#1F2937"/>
          <ellipse cx="0" cy="1.8" rx="2.2" ry="1.5" fill="#451A03"/>
        </g>
      </g>
    </svg>
  `);
}

function buildButterflySvg(wingHex: string, accentHex: string): string {
  return svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
      <g opacity="0.34" stroke="${accentHex}" stroke-width="1.2">
        <g transform="translate(24 24)">
          <ellipse cx="-7" cy="-4" rx="7" ry="5" fill="${wingHex}" transform="rotate(-20 -7 -4)"/>
          <ellipse cx="7" cy="-4" rx="7" ry="5" fill="${wingHex}" transform="rotate(20 7 -4)"/>
          <ellipse cx="-5" cy="5" rx="5" ry="4" fill="${accentHex}" transform="rotate(20 -5 5)"/>
          <ellipse cx="5" cy="5" rx="5" ry="4" fill="${accentHex}" transform="rotate(-20 5 5)"/>
          <line x1="0" y1="-8" x2="0" y2="9" stroke="#1E293B" stroke-width="2" stroke-linecap="round"/>
        </g>
        <g transform="translate(70 68)">
          <ellipse cx="-7" cy="-4" rx="7" ry="5" fill="${wingHex}" transform="rotate(-20 -7 -4)"/>
          <ellipse cx="7" cy="-4" rx="7" ry="5" fill="${wingHex}" transform="rotate(20 7 -4)"/>
          <ellipse cx="-5" cy="5" rx="5" ry="4" fill="${accentHex}" transform="rotate(20 -5 5)"/>
          <ellipse cx="5" cy="5" rx="5" ry="4" fill="${accentHex}" transform="rotate(-20 5 5)"/>
          <line x1="0" y1="-8" x2="0" y2="9" stroke="#1E293B" stroke-width="2" stroke-linecap="round"/>
        </g>
      </g>
    </svg>
  `);
}

function buildHeartSvg(fillHex: string): string {
  return svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" width="88" height="88" viewBox="0 0 88 88">
      <g opacity="0.32" fill="${fillHex}">
        <path d="M22 30 C16 24, 16 14, 24 14 C28 14, 31 17, 32 20 C33 17, 36 14, 40 14 C48 14, 48 24, 42 30 L32 39 Z" transform="translate(-8 0) scale(0.85)"/>
        <path d="M22 30 C16 24, 16 14, 24 14 C28 14, 31 17, 32 20 C33 17, 36 14, 40 14 C48 14, 48 24, 42 30 L32 39 Z" transform="translate(36 42) scale(0.85)"/>
      </g>
    </svg>
  `);
}

function buildStarSvg(fillHex: string): string {
  return svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" width="90" height="90" viewBox="0 0 90 90">
      <g opacity="0.32" fill="${fillHex}">
        <polygon points="22,8 25,17 34,17 27,22 30,31 22,26 14,31 17,22 10,17 19,17"/>
        <polygon points="66,50 69,59 78,59 71,64 74,73 66,68 58,73 61,64 54,59 63,59"/>
      </g>
    </svg>
  `);
}

function buildPolkaDotsSvg(dotHex: string): string {
  return svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
      <g opacity="0.28" fill="${dotHex}">
        <circle cx="16" cy="16" r="5"/>
        <circle cx="48" cy="48" r="5"/>
      </g>
    </svg>
  `);
}

function buildWaveSvg(waveHex: string): string {
  return svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" width="96" height="64" viewBox="0 0 96 64">
      <g opacity="0.28" fill="none" stroke="${waveHex}" stroke-width="2.2" stroke-linecap="round">
        <path d="M0 18 Q 24 6, 48 18 T 96 18"/>
        <path d="M0 46 Q 24 34, 48 46 T 96 46"/>
      </g>
    </svg>
  `);
}

function buildDiamondSvg(fillHex: string, strokeHex: string): string {
  return svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" width="84" height="84" viewBox="0 0 84 84">
      <g opacity="0.3" fill="${fillHex}" stroke="${strokeHex}" stroke-width="1.4">
        <polygon points="22,8 34,20 22,32 10,20"/>
        <polygon points="64,48 76,60 64,72 52,60"/>
      </g>
    </svg>
  `);
}

function buildCheckeredSvg(fillHex: string): string {
  return svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">
      <g opacity="0.14" fill="${fillHex}">
        <rect x="0" y="0" width="24" height="24"/>
        <rect x="24" y="24" width="24" height="24"/>
      </g>
    </svg>
  `);
}

function buildTextMotifSvg(glyph: string, colorHex: string): string {
  const safeGlyph = glyph.replace(/[<>&"']/g, "");
  return svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
      <g opacity="0.32" fill="${colorHex}" font-family="system-ui, sans-serif" font-size="22" font-weight="700">
        <text x="16" y="34">${safeGlyph}</text>
        <text x="58" y="78">${safeGlyph}</text>
      </g>
    </svg>
  `);
}

function buildUniversalBadgePatternSvg(label: string, fillHex: string, strokeHex: string): string {
  const tag = label.replace(/[<>&"']/g, "").slice(0, 10);
  return svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" width="128" height="96" viewBox="0 0 128 96">
      <g opacity="0.26">
        <rect x="8" y="10" width="52" height="22" rx="11" fill="${fillHex}" stroke="${strokeHex}" stroke-width="1.2"/>
        <text x="34" y="25" text-anchor="middle" fill="${strokeHex}" font-family="system-ui, sans-serif" font-size="9.5" font-weight="700">${tag}</text>
        <rect x="68" y="56" width="52" height="22" rx="11" fill="${fillHex}" stroke="${strokeHex}" stroke-width="1.2"/>
        <text x="94" y="71" text-anchor="middle" fill="${strokeHex}" font-family="system-ui, sans-serif" font-size="9.5" font-weight="700">${tag}</text>
      </g>
    </svg>
  `);
}

const PATTERN_SVG_MAP: Record<Exclude<NotepadPatternId, "ruled" | "custom">, string> = {
  bananas: buildBananaSvg("#FDE047", "#B45309"),
  florals: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
      <g opacity="0.34">
        <g transform="translate(22 24)">
          <circle cx="0" cy="-7" r="4.5" fill="#F97316"/>
          <circle cx="7" cy="-2" r="4.5" fill="#F97316"/>
          <circle cx="4" cy="6" r="4.5" fill="#F97316"/>
          <circle cx="-4" cy="6" r="4.5" fill="#F97316"/>
          <circle cx="-7" cy="-2" r="4.5" fill="#F97316"/>
          <circle cx="0" cy="0" r="3" fill="#FACC15"/>
        </g>
        <g transform="translate(72 26)">
          <circle cx="0" cy="-6" r="4" fill="#3B82F6"/>
          <circle cx="6" cy="-1" r="4" fill="#3B82F6"/>
          <circle cx="4" cy="5" r="4" fill="#3B82F6"/>
          <circle cx="-4" cy="5" r="4" fill="#3B82F6"/>
          <circle cx="-6" cy="-1" r="4" fill="#3B82F6"/>
          <circle cx="0" cy="0" r="2.6" fill="#FDE047"/>
        </g>
        <g transform="translate(48 68)">
          <circle cx="0" cy="-7" r="4.5" fill="#FB7185"/>
          <circle cx="7" cy="-2" r="4.5" fill="#FB7185"/>
          <circle cx="4" cy="6" r="4.5" fill="#FB7185"/>
          <circle cx="-4" cy="6" r="4.5" fill="#FB7185"/>
          <circle cx="-7" cy="-2" r="4.5" fill="#FB7185"/>
          <circle cx="0" cy="0" r="3" fill="#FBBF24"/>
        </g>
      </g>
    </svg>
  `),
  pines: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" width="88" height="88" viewBox="0 0 88 88">
      <g opacity="0.28" fill="none" stroke="#15803D" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">
        <path d="M22 10 L13 24 L31 24 Z M22 19 L11 33 L33 33 Z M22 33 L22 39"/>
        <path d="M64 16 L55 30 L73 30 Z M64 25 L53 40 L75 40 Z M64 40 L64 46"/>
        <path d="M42 48 L33 62 L51 62 Z M42 57 L31 72 L53 72 Z M42 72 L42 78"/>
      </g>
    </svg>
  `),
  leaves: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
      <g opacity="0.32">
        <path d="M24 14 C18 22, 18 32, 24 38 C30 32, 30 22, 24 14 Z" fill="#D97706"/>
        <path d="M24 16 L24 41" stroke="#92400E" stroke-width="1.4"/>
        <path d="M70 20 C62 24, 60 34, 66 42 C74 38, 76 28, 70 20 Z" fill="#EA580C"/>
        <circle cx="32" cy="70" r="6" fill="#F59E0B"/>
        <path d="M74 62 C68 68, 68 78, 74 84 C80 78, 80 68, 74 62 Z" fill="#CA8A04"/>
      </g>
    </svg>
  `),
};

const SPOKEN_COLOR_MAP: Record<
  string,
  { tint: string; paperPastel: string; paperDark: string; stroke: string }
> = {
  pink: { tint: "#F472B6", paperPastel: "#FFF0F6", paperDark: "#2E1322", stroke: "#BE185D" },
  rose: { tint: "#FB7185", paperPastel: "#FFEFF4", paperDark: "#2B121D", stroke: "#BE123C" },
  lavender: { tint: "#A78BFA", paperPastel: "#F1EAFF", paperDark: "#1F132B", stroke: "#6D28D9" },
  purple: { tint: "#9333EA", paperPastel: "#F3E8FF", paperDark: "#20122E", stroke: "#6B21A8" },
  violet: { tint: "#7C3AED", paperPastel: "#F1EAFF", paperDark: "#1B1330", stroke: "#5B21B6" },
  blue: { tint: "#60A5FA", paperPastel: "#EAF4FF", paperDark: "#0F1D33", stroke: "#1D4ED8" },
  sky: { tint: "#38BDF8", paperPastel: "#E8F6FF", paperDark: "#0D1E2E", stroke: "#0284C7" },
  aqua: { tint: "#2DD4BF", paperPastel: "#E6FFFB", paperDark: "#0D2426", stroke: "#0D9488" },
  teal: { tint: "#14B8A6", paperPastel: "#E6FAF7", paperDark: "#0E2421", stroke: "#0F766E" },
  mint: { tint: "#34D399", paperPastel: "#E6FAF4", paperDark: "#0F241A", stroke: "#047857" },
  green: { tint: "#4ADE80", paperPastel: "#ECFDF5", paperDark: "#0F241A", stroke: "#15803D" },
  yellow: { tint: "#FACC15", paperPastel: "#FFFDF0", paperDark: "#24200F", stroke: "#B45309" },
  gold: { tint: "#F59E0B", paperPastel: "#FFF9E6", paperDark: "#241D0E", stroke: "#B45309" },
  peach: { tint: "#FDBA74", paperPastel: "#FFF0E6", paperDark: "#2B1B12", stroke: "#C2410C" },
  orange: { tint: "#FB923C", paperPastel: "#FFF4EB", paperDark: "#29180E", stroke: "#C2410C" },
  red: { tint: "#F87171", paperPastel: "#FEF2F2", paperDark: "#2A1215", stroke: "#B91C1C" },
  brown: { tint: "#D97706", paperPastel: "#FDF3E7", paperDark: "#231A16", stroke: "#78350F" },
  cream: { tint: "#D97706", paperPastel: "#FDF3D7", paperDark: "#1E293B", stroke: "#92400E" },
};

const EXTENDED_EMOJI_MOTIFS: Array<[RegExp, string, string]> = [
  [/\b(?:unicorn|unicorns)\b/i, "🦄", "Unicorns"],
  [/\b(?:butterfly|butterflies)\b/i, "🦋", "Butterflies"],
  [/\b(?:cat|cats|kitty|kitties)\b/i, "🐱", "Cute cats"],
  [/\b(?:dog|dogs|puppy|puppies|paw|paws)\b/i, "🐾", "Paw prints"],
  [/\b(?:cloud|clouds|cloudy)\b/i, "☁", "Fluffy clouds"],
  [/\b(?:moon|crescent)\b/i, "🌙", "Crescent moons"],
  [/\b(?:sun|sunny|sunshine)\b/i, "☀", "Sunshine"],
  [/\b(?:cherry|cherries)\b/i, "🍒", "Cherries"],
  [/\b(?:strawberry|strawberries)\b/i, "🍓", "Strawberries"],
  [/\b(?:coffee|latte|tea|cup)\b/i, "☕", "Coffee cups"],
  [/\b(?:crown|crowns|royal)\b/i, "👑", "Crowns"],
  [/\b(?:music|melody|musical)\b/i, "♪", "Music notes"],
  [/\b(?:smile|smiley|happy)\b/i, "☺", "Smiles"],
  [/\b(?:sparkle|sparkles|glitter)\b/i, "✦", "Sparkles"],
  [/\b(?:book|books|study)\b/i, "📖", "Study books"],
  [/\b(?:lightning|bolt|bolts)\b/i, "⚡", "Lightning"],
  [/\b(?:snowflake|snowflakes|snow)\b/i, "❄", "Snowflakes"],
];

function extractCustomTopicLabel(rawPrompt: string): string {
  return rawPrompt
    .replace(/^(?:can\s+you\s+|could\s+you\s+|please\s+)?/i, "")
    .replace(
      /^(?:form|make|generate|create|draw|sketch|put|add|set|change|switch|give\s+me|design|decorate)\s+(?:a|an|the|like|some)?\s*/i,
      "",
    )
    .replace(/\b(?:like|pattern|patterns|wallpaper|background|theme|on\s+(?:the\s+)?notepad|to\s+(?:the\s+)?notepad|for\s+me)\b/gi, "")
    .replace(/\s+/g, " ")
    .replace(/[?.!,]+$/, "")
    .trim();
}

/**
 * Universal custom notepad style & pattern synthesizer:
 * Generates rainbow arcs, teddy bears, tinted bananas, butterflies, hearts,
 * stars, polka dots, waves, checkered grids, or ANY custom topic spoken/typed!
 */
export function generateCustomStyleFromVoice(rawPrompt: string): {
  notepad?: NotepadSelection;
  penColor?: string;
  description: string;
} | null {
  const lower = rawPrompt.toLowerCase();

  // Check pen / ink colour commands first
  if (/\b(?:pen|ink)\b/i.test(lower) && !/\b(?:pattern|notepad|paper|background)\b/i.test(lower)) {
    const matchedInk = PEN_INK_OPTIONS.find(
      (opt) =>
        lower.includes(opt.label.toLowerCase()) ||
        lower.includes(opt.id.toLowerCase()),
    );
    if (matchedInk) {
      return {
        penColor: matchedInk.color,
        description: `Switched pen ink to ${matchedInk.label}.`,
      };
    }
    for (const [word, info] of Object.entries(SPOKEN_COLOR_MAP)) {
      if (new RegExp(`\\b${word}\\b`, "i").test(lower)) {
        return {
          penColor: info.stroke,
          description: `Switched pen ink to ${word}.`,
        };
      }
    }
    if (/\b(?:white|chalk)\b/i.test(lower)) {
      return { penColor: "#F8FAFC", description: "Switched pen ink to chalk white." };
    }
    if (/\b(?:black|dark)\b/i.test(lower)) {
      return { penColor: "#1E293B", description: "Switched pen ink to charcoal black." };
    }
  }

  const matchedColorName = Object.keys(SPOKEN_COLOR_MAP).find((name) =>
    new RegExp(`\\b${name}\\b`, "i").test(lower),
  );
  const wantsDark = /\b(?:dark|black|midnight|night)\b/i.test(lower);
  const colorMeta = matchedColorName
    ? SPOKEN_COLOR_MAP[matchedColorName]
    : undefined;
  const basePaperColor = wantsDark
    ? colorMeta?.paperDark ?? "#111827"
    : colorMeta?.paperPastel ?? "#FDF3D7";

  const makeCustom = (
    svgUrl: string,
    label: string,
    paperHex = basePaperColor,
  ): { notepad: NotepadSelection; description: string } => {
    const formattedLabel =
      label.charAt(0).toUpperCase() + label.slice(1);
    return {
      notepad: {
        category: "pattern",
        color: paperHex,
        pattern: "custom",
        customPatternSvgDataUrl: svgUrl,
        customPatternLabel: formattedLabel,
      },
      description: `Generated ${formattedLabel} pattern on your notepad.`,
    };
  };

  if (/\brainbows?\b/i.test(lower)) {
    return makeCustom(
      buildRainbowSvg(),
      matchedColorName ? `${matchedColorName} rainbow` : "Rainbow",
      colorMeta?.paperPastel ?? "#F4FAFF",
    );
  }

  if (/\b(?:teddy\s*bear|teddy|bear|bears)\b/i.test(lower)) {
    const fur = colorMeta ? colorMeta.tint : "#D9A066";
    const ear = colorMeta ? colorMeta.paperPastel : "#FDE68A";
    return makeCustom(
      buildTeddyBearSvg(fur, ear),
      matchedColorName ? `${matchedColorName} teddy bears` : "Teddy bears",
      colorMeta?.paperPastel ?? "#FFF8EE",
    );
  }

  if (/\bbananas?\b/i.test(lower)) {
    const fill = colorMeta ? colorMeta.tint : "#FDE047";
    const stroke = colorMeta ? colorMeta.stroke : "#B45309";
    return makeCustom(
      buildBananaSvg(fill, stroke),
      matchedColorName ? `${matchedColorName} bananas` : "Bananas",
      colorMeta?.paperPastel ?? "#FFFDF3",
    );
  }

  if (/\bbutterfl(?:y|ies)\b/i.test(lower)) {
    const wing = colorMeta ? colorMeta.tint : "#C084FC";
    const accent = colorMeta ? colorMeta.stroke : "#7C3AED";
    return makeCustom(
      buildButterflySvg(wing, accent),
      matchedColorName ? `${matchedColorName} butterflies` : "Butterflies",
      colorMeta?.paperPastel ?? "#FAF5FF",
    );
  }

  if (/\bhearts?\b/i.test(lower)) {
    return makeCustom(
      buildHeartSvg(colorMeta ? colorMeta.tint : "#FB7185"),
      matchedColorName ? `${matchedColorName} hearts` : "Hearts",
      colorMeta?.paperPastel ?? "#FFF1F5",
    );
  }

  if (/\b(?:stars?|galax(?:y|ies)|constellation)\b/i.test(lower)) {
    return makeCustom(
      buildStarSvg(colorMeta ? colorMeta.tint : "#60A5FA"),
      matchedColorName ? `${matchedColorName} stars` : "Stars",
      basePaperColor,
    );
  }

  if (/\b(?:dots?|polka)\b/i.test(lower)) {
    return makeCustom(
      buildPolkaDotsSvg(colorMeta ? colorMeta.tint : "#3B82F6"),
      matchedColorName ? `${matchedColorName} polka dots` : "Polka dots",
      basePaperColor,
    );
  }

  if (/\b(?:waves?|ocean|sea|water)\b/i.test(lower)) {
    return makeCustom(
      buildWaveSvg(colorMeta ? colorMeta.tint : "#0EA5E9"),
      matchedColorName ? `${matchedColorName} waves` : "Ocean waves",
      colorMeta?.paperPastel ?? "#EFF9FF",
    );
  }

  if (/\b(?:diamonds?|gems?|crystals?)\b/i.test(lower)) {
    return makeCustom(
      buildDiamondSvg(
        colorMeta ? colorMeta.tint : "#38BDF8",
        colorMeta ? colorMeta.stroke : "#0284C7",
      ),
      matchedColorName ? `${matchedColorName} diamonds` : "Diamonds",
      basePaperColor,
    );
  }

  if (/\b(?:checkered|checks?|checker|grid|plaid)\b/i.test(lower)) {
    return makeCustom(
      buildCheckeredSvg(colorMeta ? colorMeta.stroke : "#2563EB"),
      matchedColorName ? `${matchedColorName} checkered` : "Checkered grid",
      basePaperColor,
    );
  }

  if (/\b(?:flowers?|florals?|daisies)\b/i.test(lower)) {
    return {
      notepad: {
        category: "pattern",
        color: colorMeta?.paperPastel ?? "#FFF9FC",
        pattern: "florals",
      },
      description: "Applied spring florals pattern to your notepad.",
    };
  }

  if (/\b(?:pines?|trees?|forest)\b/i.test(lower)) {
    return {
      notepad: {
        category: "pattern",
        color: colorMeta?.paperPastel ?? "#F6FBF7",
        pattern: "pines",
      },
      description: "Applied pine trees pattern to your notepad.",
    };
  }

  if (/\b(?:leaves|leaf|autumn|fall)\b/i.test(lower)) {
    return {
      notepad: {
        category: "pattern",
        color: colorMeta?.paperPastel ?? "#FFF9F2",
        pattern: "leaves",
      },
      description: "Applied autumn leaves pattern to your notepad.",
    };
  }

  for (const [re, glyph, label] of EXTENDED_EMOJI_MOTIFS) {
    if (re.test(lower)) {
      return makeCustom(
        buildTextMotifSvg(glyph, colorMeta?.stroke ?? "#2563EB"),
        matchedColorName ? `${matchedColorName} ${label}` : label,
        basePaperColor,
      );
    }
  }

  if (colorMeta && !/\bpattern\b/i.test(lower)) {
    return {
      notepad: {
        category: wantsDark ? "dark" : "pastel",
        color: basePaperColor,
        pattern: "ruled",
      },
      description: `Changed your notepad paper to ${
        wantsDark && !matchedColorName ? "dark" : matchedColorName ?? "pastel"
      }.`,
    };
  }

  // Universal fallback: generate a crisp titled badge pattern for ANY topic!
  const topic = extractCustomTopicLabel(rawPrompt);
  if (topic) {
    return makeCustom(
      buildUniversalBadgePatternSvg(
        topic,
        colorMeta?.tint ?? "#93C5FD",
        colorMeta?.stroke ?? "#1D4ED8",
      ),
      topic,
      basePaperColor,
    );
  }

  if (wantsDark) {
    return {
      notepad: {
        category: "dark",
        color: "#111827",
        pattern: "ruled",
      },
      description: "Switched your notepad paper to dark mode.",
    };
  }

  return null;
}

/** Return true when a 6-digit hex color is dark enough to need light paper lines/ink. */
export function isDarkHexColor(hex: string): boolean {
  const clean = hex.trim().replace("#", "");
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.52;
}

/**
 * Build inline style properties strictly for the spiral notepad sheet element.
 * Keeps crisp horizontal ruled lines layered above optional motifs everywhere.
 */
export function getNotepadPaperStyle(selection: NotepadSelection): {
  backgroundColor: string;
  backgroundImage: string;
  backgroundSize: string;
  darkSheet: boolean;
} {
  const darkSheet =
    selection.category === "dark" || isDarkHexColor(selection.color);
  const ruleLine = darkSheet
    ? "rgba(255, 255, 255, 0.18)"
    : "rgba(37, 99, 235, 0.24)";
  const ruledLayer = `repeating-linear-gradient(transparent 0px, transparent 35px, ${ruleLine} 36px)`;

  if (selection.pattern === "custom" && selection.customPatternSvgDataUrl) {
    return {
      backgroundColor: selection.color,
      backgroundImage: `${ruledLayer}, ${selection.customPatternSvgDataUrl}`,
      backgroundSize: "100% 36px, 112px 104px",
      darkSheet,
    };
  }

  if (
    selection.category === "pattern" &&
    selection.pattern !== "ruled" &&
    selection.pattern !== "custom"
  ) {
    const patternMeta = PATTERN_PRESETS.find((p) => p.id === selection.pattern);
    const bgColor = patternMeta?.baseColor ?? selection.color ?? "#FDF3D7";
    return {
      backgroundColor: bgColor,
      backgroundImage: `${ruledLayer}, ${PATTERN_SVG_MAP[selection.pattern]}`,
      backgroundSize: "100% 36px, 96px 96px",
      darkSheet: false,
    };
  }

  return {
    backgroundColor: selection.color,
    backgroundImage: ruledLayer,
    backgroundSize: "100% 36px",
    darkSheet,
  };
}
