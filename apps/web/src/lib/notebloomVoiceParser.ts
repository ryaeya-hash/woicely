import { parseGlobalVoiceCommand, type VoiceCommandAction } from "./voiceCommandRouter.ts";

export type NoteBloomTheme = "floral" | "hearts" | "lavender" | "sage" | "classic";
export type NoteBloomHand = "cursive" | "clean" | "casual" | "rounded" | "script";

export type NoteBloomVoiceCommand =
  | { type: "route"; action: VoiceCommandAction }
  | { type: "confirm_send" }
  | { type: "cancel_send" }
  | { type: "stop_listening" }
  | { type: "chat"; reply: string }
  | { type: "create_notebook"; name: string }
  | { type: "rename_notebook"; name: string }
  | { type: "select_notebook"; name: string }
  | { type: "open_book" }
  | { type: "close_book" }
  | { type: "front_cover" }
  | { type: "new_page" }
  | { type: "goto_page"; target: number | "next" | "prev" | "first" | "last" }
  | { type: "set_title"; title: string }
  | { type: "set_page_theme"; theme: NoteBloomTheme }
  | { type: "set_handwriting"; handwriting: NoteBloomHand }
  | { type: "set_pen_color"; color: string; label: string }
  | { type: "highlight_text"; text: string }
  | { type: "erase_text"; text: string }
  | { type: "demo_write" }
  | { type: "add_diagram"; topic: string }
  | { type: "organise"; mode: "organise" | "summary" | "key_points" }
  | { type: "save" }
  | { type: "send"; target?: string }
  | { type: "copy" }
  | { type: "download"; format: "md" | "txt" | "pdf" }
  | { type: "delete_page" }
  | { type: "delete_edit"; target: "word" | "sentence" | "line" | "all" }
  | { type: "dictate"; text: string };

const POLITE_PREFIX_RE =
  /^(?:(?:hey|hi|hello|okay|ok)\s+)?(?:(?:notebloom|note\s+bloom)[,\s]+)?(?:(?:can|could|would|will)\s+you\s+)?(?:please\s+)?/i;

const CHATTER_RE =
  /^(?:(?:hi|hello|hey)(?:\s+there)?\s+(?:notebloom|note\s+bloom)|how\s+are\s+you(?:\s+doing)?)$/i;

const STOP_LISTENING_RE =
  /^(?:stop(?:\s+listening)?|mute(?:\s+mic)?|pause\s+(?:listening|mic)|that'?s\s+all|never\s+mind)$/i;

const CONFIRM_RE = /^(?:confirm|yes(?:\s+send(?:\s+it)?)?|go\s+ahead|send\s+now|do\s+it)$/i;
const CANCEL_RE = /^(?:cancel|no|don'?t\s+send|abort|nevermind|never\s+mind)$/i;

const PEN_COLOR_NAMED: { match: RegExp; color: string; label: string }[] = [
  { match: /\b(?:navy|dark\s*blue|indigo)\b/i, color: "#1e293b", label: "Midnight Ink" },
  { match: /\b(?:royal\s*blue|blue)\b/i, color: "#2563eb", label: "Royal Blue" },
  { match: /\b(?:emerald|green|teal)\b/i, color: "#0f766e", label: "Emerald" },
  { match: /\b(?:purple|violet|lavender)\b/i, color: "#7c3aed", label: "Purple" },
  { match: /\b(?:rose|pink|magenta|red)\b/i, color: "#be185d", label: "Rose Ink" },
  { match: /\b(?:gold|amber|brown|bronze|orange)\b/i, color: "#8a5a00", label: "Amber Gold" },
  { match: /\bblack\b/i, color: "#111827", label: "Black Ink" },
  { match: /\bwhite\b/i, color: "#f8fafc", label: "White Chalk" },
];

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  first: 1,
  two: 2,
  second: 2,
  three: 3,
  third: 3,
  four: 4,
  fourth: 4,
  five: 5,
  fifth: 5,
  six: 6,
  sixth: 6,
  seven: 7,
  seventh: 7,
  eight: 8,
  eighth: 8,
  nine: 9,
  ninth: 9,
  ten: 10,
  tenth: 10,
};

function normalizeSpeechText(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

function stripPolitePrefix(raw: string): string {
  return raw.replace(POLITE_PREFIX_RE, "").trim();
}

/**
 * Convert spoken punctuation and layout phrases ("comma", "exclamation mark",
 * "question mark", "new line", "new paragraph") into literal text marks like a
 * keyboard voice dictation microphone.
 */
export function applySpokenPunctuation(raw: string): string {
  let text = raw
    .replace(/\b(?:new\s+paragraph|next\s+paragraph)\b/gi, "\n\n")
    .replace(/\b(?:new\s+line|next\s+line|line\s+break)\b/gi, "\n")
    .replace(/\b(?:bullet\s+point|new\s+bullet|add\s+bullet)\b/gi, "\n- ")
    .replace(/\b(?:exclamation\s+mark|exclamation\s+point|exclamation)\b/gi, "!")
    .replace(/\b(?:question\s+mark|interrogation\s+mark)\b/gi, "?")
    .replace(/\b(?:full\s+stop|period)\b/gi, ".")
    .replace(/\bcomma\b/gi, ",")
    .replace(/\b(?:semi\s*colon)\b/gi, ";")
    .replace(/\bcolon\b/gi, ":")
    .replace(/\b(?:open\s+parenthesis|open\s+bracket)\b/gi, "(")
    .replace(/\b(?:close\s+parenthesis|close\s+bracket)\b/gi, ")")
    .replace(/\b(?:open\s+quote|open\s+quotation)\b/gi, "\"")
    .replace(/\b(?:close\s+quote|close\s+quotation)\b/gi, "\"")
    .replace(/\b(?:hyphen|dash)\b/gi, " - ");

  // Collapse extra spaces while preserving intentional newlines.
  text = text
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/[ \t]+([,.;!?):])/g, "$1")
    .replace(/(\()[ \t]+/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return text;
}

/** Clean spoken dictation into ready-to-write text while preserving exact user words & punctuation. */
export function cleanNoteDictation(raw: string): string {
  let text = normalizeSpeechText(raw);
  if (!text) return "";

  text = text
    .replace(/\b(?:um+|uh+|er+|ah+|hmm+|mm+)\b[,\s]*/gi, " ")
    .replace(/\b(?:you\s+know|i\s+mean)\b[,\s]*/gi, " ")
    .trim()
    .replace(
      /^(?:i\s+was\s+(?:just\s+)?(?:thinking|saying|telling\s+you)\s+(?:that\s+)?|what\s+i\s+wanted\s+to\s+(?:say|note|write)\s+(?:was|is)\s+(?:that\s+)?)/i,
      "",
    );

  const punctuated = applySpokenPunctuation(text);
  if (!punctuated) return "";
  return /^[a-z]/.test(punctuated)
    ? punctuated.charAt(0).toUpperCase() + punctuated.slice(1)
    : punctuated;
}

/**
 * Parse natural spoken input inside NoteBloom into notebook/page/diagram/voice-control
 * commands, cross-agent routing, or cleaned dictation text.
 */
export function parseNoteBloomVoiceCommand(
  rawText: string,
  options: { awaitingSendConfirm?: boolean } = {},
): NoteBloomVoiceCommand {
  const cleanedRaw = normalizeSpeechText(rawText);
  if (!cleanedRaw) {
    return { type: "chat", reply: "I'm listening. Speak a note, create a notebook, or ask for a diagram." };
  }

  const stripped = stripPolitePrefix(cleanedRaw);

  // Explicitly quoted wording is note content, even when it begins with an
  // action verb such as "Generate". Preserve the words without the quotes.
  const quotedDictation = stripped.match(
    /^(?:write|note|jot)\s+(?:down\s+)?(?:the\s+exact\s+words\s+)?["“'](.+?)["”'][.!?]*$/i,
  );
  if (quotedDictation?.[1]?.trim()) {
    return { type: "dictate", text: quotedDictation[1].trim() };
  }

  if (options.awaitingSendConfirm) {
    if (CONFIRM_RE.test(stripped)) return { type: "confirm_send" };
    if (CANCEL_RE.test(stripped)) return { type: "cancel_send" };
  }

  // 1. Global agent/home/theme routing (take me to Woicely, open Ticksy, light mode, etc.)
  const routed = parseGlobalVoiceCommand(cleanedRaw, "notebloom");
  if (routed) {
    return { type: "route", action: routed };
  }

  // 2. Stop / pause mic
  if (STOP_LISTENING_RE.test(stripped)) {
    return { type: "stop_listening" };
  }

  // 3. Casual social chatter (keep off the notebook page)
  if (CHATTER_RE.test(cleanedRaw)) {
    if (/thank/i.test(cleanedRaw)) {
      return { type: "chat", reply: "You're welcome! Ready whenever you want to add notes or diagrams." };
    }
    if (/how\s+are\s+you/i.test(cleanedRaw)) {
      return { type: "chat", reply: "Doing great and ready to write in your notebook!" };
    }
    return { type: "chat", reply: "Hi! Tell me what to write, create a notebook, or say add a diagram." };
  }

  // 3b. Book cover open / close / back-to-front + demo writing
  if (/^(?:open|flip\s+open|unfold|open\s+up)\s+(?:the\s+|my\s+)?(?:book|cover|notebook)$/i.test(stripped) || /^open\s+book$/i.test(stripped)) {
    return { type: "open_book" };
  }
  if (/^(?:flip\s+(?:back\s+)?to\s+(?:the\s+)?front\s+cover|show\s+front\s+cover|front\s+cover)$/i.test(stripped)) {
    return { type: "front_cover" };
  }
  if (/^(?:close|shut)\s+(?:the\s+|my\s+)?(?:book|notebook)$/i.test(stripped) || /^(?:show|go\s+to)\s+(?:the\s+)?(?:end|back)(?:\s+cover)?$/i.test(stripped)) {
    return { type: "close_book" };
  }
  if (/^(?:demo\s+write|show\s+pen\s+writing|test\s+pen)$/i.test(stripped)) {
    return { type: "demo_write" };
  }

  // 4. Create / rename notebook or folder
  const renameNbMatch = stripped.match(
    /^(?:rename|change(?:\s+the)?\s+(?:book|notebook|folder)\s+name|call\s+this\s+(?:book|notebook|folder)|set\s+(?:book|notebook|folder)\s+name)(?:\s+(?:the\s+|this\s+)?(?:book|notebook|folder))?(?:\s+(?:to|as))?\s+(.+)$/i,
  );
  if (renameNbMatch) {
    const name = renameNbMatch[1].replace(/^["']|["']$/g, "").replace(/[.!?]+$/, "").trim();
    if (name) {
      return { type: "rename_notebook", name: name.charAt(0).toUpperCase() + name.slice(1) };
    }
  }

  const createNbMatch = stripped.match(
    /^(?:create|make|start|add|open\s+a?\s*new)\s+(?:a\s+)?(?:new\s+)?(?:notebook|folder)(?:\s+(?:called|named|for|titled))?\s+(.+)$/i,
  );
  if (createNbMatch) {
    const name = createNbMatch[1].replace(/^["']|["']$/g, "").replace(/[.!?]+$/, "").trim();
    if (name) {
      return { type: "create_notebook", name: name.charAt(0).toUpperCase() + name.slice(1) };
    }
  }
  if (/^(?:create|make|start|add)\s+(?:a\s+)?(?:new\s+)?(?:notebook|folder)$/i.test(stripped)) {
    return { type: "create_notebook", name: "" };
  }

  // 5. Switch / select notebook or folder
  const selectNbMatch =
    stripped.match(/^(?:open|switch\s+to|go\s+to|show|select)\s+(?:the\s+)?(?:notebook|folder)\s+(.+)$/i) ||
    stripped.match(/^(?:open|switch\s+to|go\s+to|show|select)\s+(?:my\s+)?(.+?)\s+(?:notebook|folder)$/i);
  if (selectNbMatch) {
    const name = selectNbMatch[1].replace(/[.!?]+$/, "").trim();
    if (name && !/^(?:page|theme|notes?)$/i.test(name)) {
      return { type: "select_notebook", name };
    }
  }

  // 6. New page / page turning / page numbers
  if (/^(?:add|create|make|start|open)\s+(?:a\s+)?new\s+(?:page|note)$/i.test(stripped) || /^new\s+page$/i.test(stripped)) {
    return { type: "new_page" };
  }
  if (/^(?:next|turn\s+(?:to\s+the\s+)?next|go\s+to\s+next)\s+page$/i.test(stripped)) {
    return { type: "goto_page", target: "next" };
  }
  if (/^(?:previous|prev|last|back\s+to\s+previous)\s+page$/i.test(stripped)) {
    return {
      type: "goto_page",
      target: /^last\s+page$/i.test(stripped) ? "last" : "prev",
    };
  }
  if (/^(?:go\s+to\s+)?first\s+page$/i.test(stripped)) {
    return { type: "goto_page", target: "first" };
  }
  const pageNumMatch = stripped.match(/^(?:go\s+to|open|turn\s+to|show)?\s*page\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i);
  if (pageNumMatch) {
    const rawNum = pageNumMatch[1].toLowerCase();
    const num = Number.isNaN(Number(rawNum)) ? NUMBER_WORDS[rawNum] : Number(rawNum);
    if (num && num >= 1) {
      return { type: "goto_page", target: num };
    }
  }

  // 7. Set page title: "set title to Cell Biology", "title it Transformers"
  const titleMatch = stripped.match(
    /^(?:set|make|change|update|rename|write)\s+(?:the\s+)?(?:note\s+|page\s+)?title(?:\s+(?:to|as))?\s+(.+)$/i,
  ) || stripped.match(/^title\s+(?:is|it|to)\s+(.+)$/i);
  if (titleMatch) {
    const title = titleMatch[1].replace(/^["']|["']$/g, "").replace(/[.!?]+$/, "").trim();
    if (title) {
      return { type: "set_title", title: title.charAt(0).toUpperCase() + title.slice(1) };
    }
  }

  // 8. Change page theme only for a direct action request. Topic mentions such
  // as "What is in the heart?" remain dictation.
  const themeAction = /^(?:change|switch|set|use|apply|make)\b/i.test(stripped);
  const themeTarget = /\b(?:theme|paper|page\s+(?:pattern|style|background)|(?:book|notebook|cover)\s+(?:colou?r|pattern|style|visuals?))\b/i.test(stripped);
  const visualThemeAlias = /\bheart\s+visuals?\b/i.test(stripped);
  if (themeAction && (themeTarget || visualThemeAlias) && /\b(?:floral|hearts?|heart\s+visuals?|lavender|sage|classic(?:\s+paper)?)\b/i.test(stripped)) {
    if (/\bfloral\b/i.test(stripped)) return { type: "set_page_theme", theme: "floral" };
    if (/\b(?:hearts?|heart\s+visuals?)\b/i.test(stripped)) return { type: "set_page_theme", theme: "hearts" };
    if (/\blavender\b/i.test(stripped)) return { type: "set_page_theme", theme: "lavender" };
    if (/\bsage\b/i.test(stripped)) return { type: "set_page_theme", theme: "sage" };
    if (/\bclassic\b/i.test(stripped)) return { type: "set_page_theme", theme: "classic" };
  }

  // 9. Change handwriting only for a direct style action, so ordinary notes
  // that mention handwriting or scripts are still written as note content.
  const handwritingAction = /^(?:change|switch|set|use|make)\b/i.test(stripped);
  const handwritingTarget = /\b(?:handwriting|writing(?:\s+style)?|font|script)\b/i.test(stripped);
  if (handwritingAction && handwritingTarget) {
    if (/\b(?:cursive|joined\s+writing|flowing\s+script)\b/i.test(stripped)) return { type: "set_handwriting", handwriting: "cursive" };
    if (/\b(?:clean|neat|print|printed|clear)\b/i.test(stripped)) return { type: "set_handwriting", handwriting: "clean" };
    if (/\b(?:casual|relaxed|informal)\b/i.test(stripped)) return { type: "set_handwriting", handwriting: "casual" };
    if (/\b(?:rounded|round)\b/i.test(stripped)) return { type: "set_handwriting", handwriting: "rounded" };
    if (/\b(?:classic\s+script|elegant\s+script|script)\b/i.test(stripped)) return { type: "set_handwriting", handwriting: "script" };
  }

  // Text formatting/editing actions target the active note instead of being
  // appended as dictation.
  const highlightMatch = stripped.match(
    /^(?:highlight|mark|emphasize)\s+(?:the\s+)?(?:(?:word|phrase|term|keyword)\s+)?["“']?(.+?)["”']?[.!?]*$/i,
  );
  if (highlightMatch?.[1]?.trim()) {
    return { type: "highlight_text", text: highlightMatch[1].trim() };
  }

  const eraseTextMatch = stripped.match(
    /^(?:erase|delete|remove)\s+(?:the\s+)?(?:word|phrase|term|text)\s+["“']?(.+?)["”']?(?:\s+from\s+(?:the\s+)?(?:note|page))?[.!?]*$/i,
  );
  if (eraseTextMatch?.[1]?.trim()) {
    return { type: "erase_text", text: eraseTextMatch[1].trim() };
  }

  // 9b. Pen ink colour
  if (/\b(?:pen|ink)\b/i.test(stripped) && /\b(?:colou?r|change|switch|use|make|set)\b/i.test(stripped)) {
    const matched = PEN_COLOR_NAMED.find((entry) => entry.match.test(stripped));
    if (matched) {
      return { type: "set_pen_color", color: matched.color, label: matched.label };
    }
  }

  // 10. Generate diagrams from a stated topic or the active page's keywords.
  const pageDiagramMatch = stripped.match(
    /^(?:add|generate|create|draw|make|build|insert|show)\s+(?:me\s+)?(?:(?:a|the)\s+)?(?:flow\s*chart|concept\s+map|diagram|visual)s?\s+(?:(?:from|using|based\s+on|with|for)\s+)?(?:(?:the\s+)?(?:keywords?|topics?|key\s+ideas?)\s+(?:in|from)\s+)?(?:whatever\s+(?:keywords?|topics?)\s+(?:are\s+there|appear)|(?:my\s+|the\s+)?(?:notes?|this\s+page|the\s+page|it|that|this))$/i,
  );
  if (pageDiagramMatch) return { type: "add_diagram", topic: "key ideas in my notes" };

  // "diagram the water cycle" / "make a diagram about the heart"
  const diagramVerbMatch = stripped.match(
    /^(?:diagram|visuali[sz]e|map)\s+(.+)$/i,
  );
  if (diagramVerbMatch) {
    const topic = diagramVerbMatch[1].replace(/[.!?]+$/, "").trim();
    if (topic) return { type: "add_diagram", topic };
  }

  // "add diagram for water cycle", "generate a diagram of human heart"
  const diagramMatch = stripped.match(
    /^(?:add|generate|create|draw|make|build|insert|show)\s+(?:me\s+)?(?:a\s+|an\s+|this\s+)?(?:flow\s*chart|concept\s+map|diagram|visual)s?(?:\s+(?:of|for|about|on|showing))?\s*(.*)$/i,
  );
  if (diagramMatch) {
    const topic = diagramMatch[1]
      .replace(/^(?:the|a|an)\s+/i, "")
      .replace(/(?:\s+on\s+(?:this|the)\s+(?:page|note)|[.!?]+)$/i, "")
      .trim();
    return { type: "add_diagram", topic };
  }

  // 11. Organise / Summary / Key Points
  if (/^(?:organi[sz]e|make\s+notebook\s+notes|clean\s+up|format)(?:\s+(?:my|the|these))?\s*(?:notes?|transcript)?$/i.test(stripped)) {
    return { type: "organise", mode: "organise" };
  }
  if (/^(?:add\s+(?:a\s+)?summary(?:\s+at\s+the\s+end)?|summari[sz]e(?:\s+(?:my|the|this))?(?:\s+notes?)?|write\s+(?:a\s+)?summary)$/i.test(stripped)) {
    return { type: "organise", mode: "summary" };
  }
  if (/^(?:extract|get|find|list|pull\s+out)\s+(?:the\s+)?key\s*points$/i.test(stripped)) {
    return { type: "organise", mode: "key_points" };
  }

  // 12. Save / Send / Copy / Download / Delete
  if (/^save(?:\s+(?:this|the|my))?(?:\s+(?:note|page|notebook))?(?:\s+now)?$/i.test(stripped)) {
    return { type: "save" };
  }

  const sendMatch = stripped.match(
    /^(?:send|share|email|mail)(?:\s+(?:this|the|my))?(?:\s+(?:note|page|notebook))?(?:\s+to\s+(.+))?$/i,
  );
  if (sendMatch) {
    const target = sendMatch[1]?.replace(/[.!?]+$/, "").trim();
    return { type: "send", ...(target ? { target } : {}) };
  }

  if (/^copy(?:\s+(?:this|the|my))?(?:\s+(?:note|page|text|notes))?(?:\s+to\s+clipboard)?$/i.test(stripped)) {
    return { type: "copy" };
  }

  if (/^(?:download|export|print)(?:\s+(?:this|the|my))?(?:\s+(?:note|page|notebook))?(?:\s+as\s+(?:pdf|markdown|md|txt|text))?$/i.test(stripped)) {
    if (/\b(pdf|print)\b/i.test(stripped)) return { type: "download", format: "pdf" };
    if (/\b(txt|text)\b/i.test(stripped)) return { type: "download", format: "txt" };
    return { type: "download", format: "md" };
  }

  if (/^delete(?:\s+(?:this|the|current))?\s+(?:note|page)$/i.test(stripped)) {
    return { type: "delete_page" };
  }

  // 12b. Keyboard-style dictation editing commands ("delete", "delete last word", "delete line", "clear page")
  if (/^(?:clear\s+(?:all|page|note|everything)|delete\s+(?:all|everything))$/i.test(stripped)) {
    return { type: "delete_edit", target: "all" };
  }
  if (/^(?:delete|remove|clear|erase)(?:\s+(?:the|last|this|these|those))?(?:,\s*(?:these|those))?\s+lines?$/i.test(stripped) || /^erase\s+(?:these|those)\s+words$/i.test(stripped)) {
    return { type: "delete_edit", target: "line" };
  }
  if (/^(?:erase|delete|remove)\s+(?:these|those)(?:\s+words?)?$/i.test(stripped)) {
    return { type: "delete_edit", target: "line" };
  }
  if (/^(?:delete|remove|clear|erase)(?:\s+(?:the|last|this|that))?\s+sentences?$/i.test(stripped)) {
    return { type: "delete_edit", target: "sentence" };
  }
  if (/^(?:delete(?:\s+(?:that|it|last\s+word|word))?|remove\s+(?:that|last\s+word)|erase(?:\s+(?:that|it|last\s+word|word))?|backspace|undo(?:\s+last)?)$/i.test(stripped)) {
    return { type: "delete_edit", target: "word" };
  }

  const eraseNamedMatch = stripped.match(
    /^(?:erase|delete|remove)\s+(?:the\s+)?(?!last\s+line|last\s+sentence|all\b|page\b|note\b|book\b)(.+?)(?:\s+from\s+(?:the\s+)?(?:note|page))?[.!?]*$/i,
  );
  if (eraseNamedMatch?.[1]?.trim()) {
    return { type: "erase_text", text: eraseNamedMatch[1].replace(/^["“']|["”']$/g, "").trim() };
  }

  // 13. Default: dictate cleanly onto the active notebook page
  const cleaned = cleanNoteDictation(cleanedRaw);
  if (!cleaned) {
    return { type: "dictate", text: "" };
  }
  return { type: "dictate", text: cleaned };
}
