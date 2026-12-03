import {
  parseGlobalVoiceCommand,
  type VoiceCommandAction,
} from "./voiceCommandRouter.ts";

export interface ExtractedChecklistItem {
  title: string;
  dueToday: boolean;
  dueDate?: string | null;
  dueTime?: string | null;
  recurrence?: "daily" | "weekdays" | "weekly" | "monthly" | null;
  category?: string;
  priority?: 1 | 2 | 3;
}

export type TodoVoiceCommand =
  | { type: "complete"; query: string }
  | { type: "uncomplete"; query: string }
  | { type: "delete"; query: string }
  | { type: "edit"; targetQuery: string; newTitle: string }
  | { type: "notepad_style"; prompt: string }
  | { type: "view"; view: "today" | "upcoming" | "completed" | "all" }
  | { type: "read_summary"; scope: "all" | "today" | "completed_today" | "important" | "next" }
  | { type: "stop_listening" }
  | { type: "start_list" }
  | { type: "chat"; reply: string }
  | { type: "route"; action: VoiceCommandAction }
  | { type: "add"; items: ExtractedChecklistItem[] };

const DISFLUENCY_RE =
  /\b(?:umm+|uh+|um+|hmm+|er+|ah+|you\s+know|basically|actually)\b[,.\s]*/gi;

const LEADING_SECRETARY_RE =
  /^(?:(?:(?:hi|hello|hey|ok|okay|alright|so|well|like)\b[,.\s]*)|(?:(?:hi|hello|hey|ok|okay)\s+)?(?:ticksy|ticky|my\s+list)\b[,:\s]*|(?:i\s+was\s+(?:just\s+)?(?:thinking|telling\s+you|saying)|i\s+am\s+(?:just\s+)?saying|what\s+i\s+wanted\s+to\s+say\s+(?:was|is)|i\s+wanted\s+to\s+(?:tell\s+you|say)|i\s+meant|what\s+i\s+meant\s+was|i\s+think|i\s+guess)\s*(?:that\s*)?|(?:can\s+you|could\s+you|would\s+you|please)\s+|(?:(?:i\s+(?:just\s+|really\s+|also\s+)?(?:need|have|want|wanted|gotta|ought|must|should)|we\s+should(?:\s+probably)?)\s+to\s+|(?:we\s+should(?:\s+probably)?)\s+)|(?:write\s+down|note\s+down|put\s+down|jot\s+down|add|make\s+a\s+note|make\s+a\s+task|create\s+a\s+task)\s*(?:that\s*)?|(?:(?:i\s+)?(?:wanted|need|have|going)\s+to|that)\s+)/i;

const PURE_STOPWORD_CHUNKS = new Set([
  "that",
  "need",
  "need to",
  "have",
  "have to",
  "want",
  "want to",
  "wanted",
  "wanted to",
  "i",
  "i need",
  "i need to",
  "i was saying",
  "was saying",
  "telling you",
  "saying",
  "uh",
  "um",
  "umm",
  "hmm",
  "like",
  "so",
  "well",
  "then",
  "and",
  "to",
  "a",
  "an",
  "the",
  "please",
  "ticksy",
]);

const SOCIAL_CHATTER_RE =
  /^(?:hi|hello|hey|good\s+(?:morning|afternoon|evening|night)|how\s+are\s+you(?:\s+doing)?|what'?s\s+up|thank\s+you|thanks(?:\s+a\s+lot)?|ok|okay|alright|got\s+it|sure|cool|nice|awesome|great|yes|yeah|yep|no|nope|wait(?:\s+a\s+second)?|hold\s+on|never\s*mind|cancel|nothing|test|testing|can\s+you\s+hear\s+me|are\s+you\s+listening|who\s+are\s+you|what\s+can\s+you\s+do)[?.!]*$/i;

const NON_TASK_QUESTION_RE =
  /^(?:who|what|when|where|why|how|are\s+you|do\s+you|did\s+you|can\s+you\s+hear|will\s+you|is\s+it|why\s+is)\b/i;

function collapseStutters(text: string): string {
  return text.replace(/\b([a-zA-Z]+)\s+\1\b/gi, "$1");
}

function polishSecretaryMeaning(chunk: string): string {
  let prev = "";
  let current = chunk
    .replace(DISFLUENCY_RE, " ")
    .replace(/\s+/g, " ")
    .trim();

  current = collapseStutters(current);

  while (current !== prev) {
    prev = current;
    if (/^(?:remind\s+me\s+to)\s+/i.test(current)) {
      break;
    }
    current = current
      .replace(LEADING_SECRETARY_RE, "")
      .replace(/^\s*like\s+/i, "")
      .replace(/^[,.;:\s]+/, "")
      .trim();
  }

  const remindMatch = current.match(
    /^(?:(?:can|could|would)\s+you\s+)?(?:please\s+)?(remind\s+me\s+to\s+.+)$/i,
  );
  if (remindMatch?.[1]) {
    current = remindMatch[1].trim();
  }

  const unpaidCustomer = current.match(
    /^(?:the\s+)?customer\s+(?:hasn'?t|has\s+not)\s+paid(?:\s+yet)?[?.!]*$/i,
  );
  if (unpaidCustomer) {
    return "Customer payment pending";
  }

  return current
    .replace(
      /\s+(?:to|on|in)\s+(?:my\s+)?(?:to[\s-]?do\s+list|checklist|notepad|list|tasks?)[?.!]*$/i,
      "",
    )
    .replace(/[?.!,;:\s]+$/, "")
    .trim();
}

function dateForWeekday(dayName: string, base = new Date()): string {
  const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const target = days.indexOf(dayName.toLowerCase());
  const date = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  let delta = (target - date.getDay() + 7) % 7;
  if (delta === 0) delta = 7;
  date.setDate(date.getDate() + delta);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function taskMetadata(raw: string): Omit<ExtractedChecklistItem, "title"> & { cleanTitle: string } {
  let cleanTitle = raw.trim();
  const lower = cleanTitle.toLowerCase();
  let dueDate: string | null = null;
  let recurrence: ExtractedChecklistItem["recurrence"] = null;
  let dueTime: string | null = null;

  if (/\b(?:every day|daily|every morning|every evening|each day)\b/i.test(lower)) recurrence = "daily";
  else if (/\b(?:every weekday|weekdays)\b/i.test(lower)) recurrence = "weekdays";
  else if (/\b(?:every week|weekly|every monday|every tuesday|every wednesday|every thursday|every friday|every saturday|every sunday)\b/i.test(lower)) recurrence = "weekly";
  else if (/\b(?:every month|monthly)\b/i.test(lower)) recurrence = "monthly";

  if (/\btomorrow\b/i.test(lower)) {
    const d = new Date(); d.setDate(d.getDate() + 1);
    dueDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  } else if (/\btoday|tonight\b/i.test(lower)) {
    const d = new Date(); dueDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  } else {
    const weekday = lower.match(/\b(?:on|by)\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i);
    if (weekday) dueDate = dateForWeekday(weekday[1]);
  }

  const time = lower.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b/i);
  if (time) {
    let hour = Number(time[1]) % 12;
    if (/p/i.test(time[3])) hour += 12;
    dueTime = `${String(hour).padStart(2, "0")}:${time[2] || "00"}`;
  }

  cleanTitle = cleanTitle
    .replace(/\b(?:tomorrow|today|tonight)\b/gi, "")
    .replace(/\b(?:on|by)\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/gi, "")
    .replace(/\b(?:every day|daily|every morning|every evening|each day|every weekday|weekdays|every week|weekly|every monday|every tuesday|every wednesday|every thursday|every friday|every saturday|every sunday|every month|monthly)\b/gi, "")
    .replace(/\b(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)\b/gi, "")
    .replace(/\s+/g, " ").replace(/[\s,;:.-]+$/, "").trim();

  if (recurrence && !dueDate) {
    const d = new Date();
    dueDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  const category = /\b(?:doctor|appointment|dentist|medicine|health)\b/i.test(raw) ? "Health"
    : /\b(?:groceries|grocery|shopping|buy)\b/i.test(raw) ? "Shopping"
    : /\b(?:assignment|study|homework|exam|class)\b/i.test(raw) ? "Study"
    : /\b(?:bill|electricity|rent|payment|pay)\b/i.test(raw) ? "Finance" : "Personal";
  const priority: 1 | 2 | 3 = /\b(?:urgent|important|high priority|asap)\b/i.test(raw) ? 1 : /\b(?:low priority|not important)\b/i.test(raw) ? 3 : 2;
  return { cleanTitle, dueToday: Boolean(dueDate && dueDate === (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; })()), dueDate, dueTime, recurrence, category, priority };
}

/**
 * Intelligent voice secretary extractor:
 * Strips disfluencies, stutters, and intro phrases while preserving dates,
 * names, numbers, and meaningful intent. Rejects obvious non-task chatter.
 */
export function extractShortChecklistItems(
  rawTranscript: string,
): ExtractedChecklistItem[] {
  const normalized = rawTranscript.trim().replace(/\s+/g, " ");
  if (!normalized) {
    return [];
  }

  const withoutWake = normalized
    .replace(/^(?:(?:hi|hello|hey|ok|okay)\s+)?(?:ticksy|ticky)[,:\s]+/i, "")
    .trim();
  if (!withoutWake || SOCIAL_CHATTER_RE.test(withoutWake)) {
    return [];
  }

  const deFillered = normalized
    .replace(DISFLUENCY_RE, " ")
    .replace(
      /,\s*(?=(?:that|i\s+(?:need|have|want|wanted|was|think)|need\s+to|have\s+to|remind\s+me)\b)/gi,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();

  const outerCleaned = polishSecretaryMeaning(deFillered);
  if (!outerCleaned || SOCIAL_CHATTER_RE.test(outerCleaned)) {
    return [];
  }

  const rawChunks = outerCleaned
    .split(/\s*(?:,|;|\band\s+then\b|\bthen\b|\band\s+also\b|\balso\b|\band\b)\s*/i)
    .map((chunk) => polishSecretaryMeaning(chunk))
    .filter((chunk) => {
      if (!chunk) return false;
      const lower = chunk.toLowerCase();
      if (PURE_STOPWORD_CHUNKS.has(lower)) return false;
      if (SOCIAL_CHATTER_RE.test(chunk)) return false;
      if (NON_TASK_QUESTION_RE.test(chunk)) return false;
      return chunk.length >= 2;
    });

  return rawChunks.map((item) => {
    const metadata = taskMetadata(item);
    const title = metadata.cleanTitle || item;
    return {
      title: title.charAt(0).toUpperCase() + title.slice(1),
      dueToday: metadata.dueToday,
      dueDate: metadata.dueDate,
      dueTime: metadata.dueTime,
      recurrence: metadata.recurrence,
      category: metadata.category,
      priority: metadata.priority,
    };
  });
}

/**
 * Parse a spoken Ticksy utterance cleanly:
 * Differentiates casual chatter, navigation ("move to Woicly"), notepad pattern
 * generation ("generate rainbow pattern"), list read-backs, task edits/deletes/checks,
 * vs genuine checklist additions.
 */
export function parseTodoVoiceCommand(
  rawTranscript: string,
): TodoVoiceCommand | null {
  const trimmedRaw = rawTranscript.trim();
  if (!trimmedRaw) {
    return null;
  }

  const cleanedRaw = trimmedRaw
    .replace(/^(?:(?:hi|hello|hey|ok|okay)\s+)?(?:woicely|woicly|ticksy|ticky)[,:\s]+/i, "")
    .replace(/^(?:um+|uh+|umm+|well|so|like)[,.\s]+/i, "")
    .trim();
  if (!cleanedRaw) {
    return {
      type: "chat",
      reply: "I'm listening. Tell me a task, a pattern, or which assistant to open.",
    };
  }

  // 1. Stop mic voice command
  if (/^(?:stop\s+listening|stop\s+voice|pause\s+listening|be\s+quiet|mute)[?.!]*$/i.test(cleanedRaw)) {
    return { type: "stop_listening" };
  }

  if (/^(?:hey\s+)?(?:start|begin|open)\s+(?:my\s+)?(?:to[ -]?do\s+)?list[?.!]*$/i.test(cleanedRaw)) {
    return { type: "start_list" };
  }
  if (/^(?:i'?m\s+done\s+(?:adding\s+)?tasks?|done\s+adding\s+tasks?|stop\s+(?:my\s+)?list|finish\s+(?:my\s+)?list)[?.!]*$/i.test(cleanedRaw)) {
    return { type: "stop_listening" };
  }

  // 2. Casual greetings / gratitude / non-task chatter -> DO NOT write onto notepad!
  if (SOCIAL_CHATTER_RE.test(cleanedRaw)) {
    if (/^(?:thank|thanks)/i.test(cleanedRaw)) {
      return { type: "chat", reply: "You're welcome! Let me know what's next." };
    }
    if (/^(?:hi|hello|hey|good\s+)/i.test(cleanedRaw)) {
      return {
        type: "chat",
        reply: "Hi! Tell me a task to write down, or say open Woicly.",
      };
    }
    return {
      type: "chat",
      reply: "Okay! Just speak whenever you want to add or check a task.",
    };
  }

  // 3. Cross-agent / Woicly navigation ("move to Woicly", "Ticksy take me to Woicly", "open Fluencia")
  const globalCmd = parseGlobalVoiceCommand(trimmedRaw, "todo");
  if (
    globalCmd &&
    (globalCmd.type !== "open_agent" || globalCmd.agentId !== "todo")
  ) {
    return { type: "route", action: globalCmd };
  }

  // 4. Dynamic notepad pattern / color / pen ink customization by voice
  // Matches: "generate rainbow pattern", "can you form pink bananas", "draw teddy bear pattern",
  // "make the notepad lavender", "change pen colour to blue", "set notepad as default page", etc.
  const isExplicitVisualVerb =
    /^(?:can\s+you\s+|please\s+)?(?:form|generate|draw|sketch|design|decorate)\b/i.test(
      cleanedRaw,
    );
  const mentionsNotepadOrVisual =
    /(?:\bnotepad\b|\bpattern\b|\bpatterns\b|\bwallpaper\b|\bbackground\b|\btheme\b|\bpaper\b|\bpen\s*(?:colour|color)?\b|\bink\b|\brainbow\b|\bteddy\b|\bbananas?\b|\bhearts?\b|\bstars?\b|\bbutterfl(?:y|ies)\b|\bflowers?\b|\bflorals?\b|\bdots?\b|\bpolka\b|\bclouds?\b|\bpines?\b|\bleaves?\b)/i.test(
      cleanedRaw,
    );
  const hasStyleChangeVerb =
    /(?:form|make|generate|create|draw|sketch|put|add|set|change|switch|turn|use|want|like|pick|select)/i.test(
      cleanedRaw,
    );
  if (
    (isExplicitVisualVerb && mentionsNotepadOrVisual) ||
    (/(?:\bnotepad\b|\bpattern\b|\bbackground\b|\btheme\b|\bpaper\b|\bpen\s*(?:colour|color)?\b|\bink\b)/i.test(
      cleanedRaw,
    ) &&
      hasStyleChangeVerb)
  ) {
    return { type: "notepad_style", prompt: cleanedRaw };
  }

  // 5. Read back tasks / check what's on the list
  if (/^what\s+have\s+i\s+completed\s+today[?.!]*$/i.test(cleanedRaw)) {
    return { type: "read_summary", scope: "completed_today" };
  }
  if (/^what\s+is\s+important\s+today[?.!]*$/i.test(cleanedRaw)) {
    return { type: "read_summary", scope: "important" };
  }
  if (/^(?:what(?:'s|\s+is)\s+next|what\s+should\s+i\s+do\s+next)[?.!]*$/i.test(cleanedRaw)) {
    return { type: "read_summary", scope: "next" };
  }
  if (/^(?:what\s+do\s+i\s+have\s+left\s+today|what\s+is\s+left\s+today|i\s+forgot\s+what\s+i\s+(?:was\s+doing|was\s+supposed\s+to\s+do)(?:\s+today)?)[?.!]*$/i.test(cleanedRaw)) {
    return { type: "read_summary", scope: "today" };
  }
  if (/^(?:what(?:'s| is| are)\s+(?:on\s+)?my\s+(?:to[\s-]?do\s+list|tasks?|list|notepad)|read\s+(?:my\s+)?(?:to[\s-]?do\s+list|tasks?|list)|how\s+many\s+tasks|what\s+do\s+i\s+need\s+to\s+do|read\s+my\s+list\s+again)[?.!]*$/i.test(cleanedRaw)) {
    return { type: "read_summary", scope: "all" };
  }

  // 6. Edit / Rename existing task by voice
  const editMatch = cleanedRaw.match(
    /^(?:please\s+)?(?:edit|change|rename|update)\s+(?:task\s+)?["']?(.+?)["']?\s+(?:to|into|as)\s+["']?(.+?)["']?[?.!]*$/i,
  );
  if (editMatch?.[1] && editMatch?.[2]) {
    const cleanedNew = polishSecretaryMeaning(editMatch[2]);
    if (cleanedNew) {
      return {
        type: "edit",
        targetQuery: editMatch[1].trim(),
        newTitle: cleanedNew.charAt(0).toUpperCase() + cleanedNew.slice(1),
      };
    }
  }

  // 7. Delete / Remove task by voice
  const deleteMatch = cleanedRaw.match(
    /^(?:please\s+)?(?:delete|remove|erase|clear|drop)\s+(?:task\s+)?(.+?)[?.!]*$/i,
  );
  if (deleteMatch?.[1]) {
    return {
      type: "delete",
      query: deleteMatch[1].trim(),
    };
  }

  // 8. Uncheck / Undo completion by voice
  const uncompleteMatch = cleanedRaw.match(
    /^(?:please\s+)?(?:uncheck|untick|reopen|mark\s+(?:as\s+)?(?:incomplete|pending|not\s+done))\s+(.+?)[?.!]*$/i,
  );
  if (uncompleteMatch?.[1]) {
    return {
      type: "uncomplete",
      query: uncompleteMatch[1].trim(),
    };
  }

  // 9. Check / Complete task by voice
  const markNamedComplete = cleanedRaw.match(
    /^(?:please\s+)?mark\s+(.+?)\s+as\s+(?:done|complete|completed|checked)[?.!]*$/i,
  );
  if (markNamedComplete?.[1]) {
    return { type: "complete", query: markNamedComplete[1].trim() };
  }

  const completeMatch = cleanedRaw.match(
    /^(?:please\s+)?(?:check(?:\s+off)?|tick(?:\s+off)?|mark(?:\s+as)?\s+(?:done|complete|completed|checked)|complete|finish|finished|i\s+(?:did|finished|completed))\s+(.+?)(?:\s+as\s+(?:done|complete|completed|checked))?[?.!]*$/i,
  );
  if (completeMatch?.[1]) {
    return {
      type: "complete",
      query: completeMatch[1].trim(),
    };
  }

  // 10. View filters
  if (/^(?:show|open|view|see)\s+(?:my\s+)?completed(?:\s+tasks)?[?.!]*$/i.test(cleanedRaw)) {
    return { type: "view", view: "completed" };
  }
  if (/^(?:show|open|view|see)\s+(?:my\s+)?upcoming(?:\s+tasks)?[?.!]*$/i.test(cleanedRaw)) {
    return { type: "view", view: "upcoming" };
  }
  if (/^(?:show|open|view|see)\s+(?:all|every)(?:\s+tasks?)?[?.!]*$/i.test(cleanedRaw)) {
    return { type: "view", view: "all" };
  }
  if (/^(?:show|open|view|see)\s+(?:my\s+)?(?:today(?:'s)?\s+)?(?:list|tasks?|to[\s-]?do)[?.!]*$/i.test(cleanedRaw)) {
    return { type: "view", view: "today" };
  }

  // 11. Catch general conversational questions so they don't pollute the notepad
  if (
    NON_TASK_QUESTION_RE.test(cleanedRaw) &&
    !/^remind\s+me\s+to\b/i.test(cleanedRaw) &&
    !/\b(?:buy|get|call|schedule|pay|book|send|email|wash|clean|study|meet)\b/i.test(
      cleanedRaw,
    )
  ) {
    return {
      type: "chat",
      reply: "Tell me what task to add, say a pattern name like rainbow, or tell me where to navigate.",
    };
  }

  // 12. Incomplete add requests need a task description, not a placeholder task.
  if (/^(?:add|create|make)\s+(?:a\s+)?(?:new\s+)?(?:task|to[ -]?do)(?:\s+(?:(?:for|on)\s+)?(?:today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?:\s+at\s+\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?)?)?[?.!]*$/i.test(cleanedRaw)) {
    return { type: "chat", reply: "Sure! What would you like the task to be?" };
  }

  // 13. Secretary extraction -> concise checklist items
  const items = extractShortChecklistItems(trimmedRaw);
  if (items.length === 0) {
    return {
      type: "chat",
      reply: "I didn't hear a task there. Tell me something to add to your notepad.",
    };
  }
  return { type: "add", items };
}
