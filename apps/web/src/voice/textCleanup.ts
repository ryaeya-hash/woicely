/** Markdown, link, emoji, and code stripping + sentence chunking for natural TTS. */

/**
 * Remove markdown formatting, links, URLs, emojis, and code blocks/backticks
 * before handing assistant text to text-to-speech.
 */
export function cleanTextForSpeech(rawText: string): string {
  if (!rawText) {
    return "";
  }

  let text = rawText;

  // 1. Remove fenced code blocks completely so TTS never reads syntax aloud.
  text = text.replace(/```[\s\S]*?```/g, " ");

  // 2. Replace markdown links [Label](url) with just their spoken label.
  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1");

  // 3. Remove bare HTTP(S) URLs and internal agent links like /app/agents/notes.
  text = text.replace(/https?:\/\/\S+/gi, " ");
  text = text.replace(/\/app\/agents\/[a-z0-9_-]+/gi, " ");

  // 4. Unwrap inline code spans (`save_note` -> save_note, or underscores -> spaces).
  text = text.replace(/`([^`]*)`/g, "$1");

  // 5. Strip markdown structural markers (headings, blockquotes, list bullets, hr).
  text = text.replace(/^\s{0,3}#{1,6}\s+/gm, "");
  text = text.replace(/^\s{0,3}>\s?/gm, "");
  text = text.replace(/^\s*[-*+]\s+/gm, "");
  text = text.replace(/^\s*\d+\.\s+/gm, "");
  text = text.replace(/^\s*([-*_]){3,}\s*$/gm, " ");

  // 6. Remove inline emphasis markers (*, _, ~).
  text = text.replace(/(\*\*|__|~~|\*|_)/g, "");

  // 7. Strip emojis, pictographs, keycap sequences, and zero-width joiners.
  text = text.replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, "");

  // 8. Normalize underscores from tool/identifier names and collapse whitespace.
  text = text.replace(/\s+/g, " ").trim();

  return text;
}

/**
 * Split cleaned speech text into smooth spoken phrases so TTS starts quickly
 * without opening/closing audio streams for tiny 2-3 word fragments.
 */
export function splitIntoSentenceChunks(cleanedText: string): string[] {
  const normalized = cleanedText.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return [];
  }

  // Split after sentence-ending punctuation (. ! ? or Devanagari danda ।)
  const rawSentences = normalized
    .split(/(?<=[.!?।])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);

  if (rawSentences.length <= 1) {
    return rawSentences.length ? rawSentences : [normalized];
  }

  // Merge very short adjacent sentences (< 48 chars) to keep browser TTS fluid
  // and prevent buffer crackling between tiny utterances.
  const merged: string[] = [];
  let buffer = "";
  for (const sentence of rawSentences) {
    if (!buffer) {
      buffer = sentence;
    } else if (buffer.length < 48 && buffer.length + sentence.length + 1 <= 180) {
      buffer = `${buffer} ${sentence}`;
    } else {
      merged.push(buffer);
      buffer = sentence;
    }
  }
  if (buffer) {
    merged.push(buffer);
  }
  return merged;
}
