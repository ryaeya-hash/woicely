import { type VoiceLangCode } from "./languages.ts";

const KANNADA_CHAR_RE = /[\u0C80-\u0CFF]/;
const DEVANAGARI_CHAR_RE = /[\u0900-\u097F]/;

const KANNADA_INDEPENDENT_VOWELS: Record<string, string> = {
  "ಅ": "a",
  "ಆ": "aa",
  "ಇ": "i",
  "ಈ": "ee",
  "ಉ": "u",
  "ಊ": "oo",
  "ಋ": "ru",
  "ೠ": "roo",
  "ಎ": "e",
  "ಏ": "e",
  "ಐ": "ai",
  "ಒ": "o",
  "ಓ": "o",
  "ಔ": "au",
};

const KANNADA_CONSONANTS: Record<string, string> = {
  "ಕ": "k",
  "ಖ": "kh",
  "ಗ": "g",
  "ಘ": "gh",
  "ಙ": "ng",
  "ಚ": "ch",
  "ಛ": "chh",
  "ಜ": "j",
  "ಝ": "jh",
  "ಞ": "ny",
  "ಟ": "t",
  "ಠ": "th",
  "ಡ": "d",
  "ಢ": "dh",
  "ಣ": "n",
  "ತ": "th",
  "ಥ": "thh",
  "ದ": "d",
  "ಧ": "dh",
  "ನ": "n",
  "ಪ": "p",
  "ಫ": "ph",
  "ಬ": "b",
  "ಭ": "bh",
  "ಮ": "m",
  "ಯ": "y",
  "ರ": "r",
  "ಱ": "r",
  "ಲ": "l",
  "ಳ": "l",
  "ೞ": "zh",
  "ವ": "v",
  "ಶ": "sh",
  "ಷ": "sh",
  "ಸ": "s",
  "ಹ": "h",
};

const KANNADA_MATRAS: Record<string, string> = {
  "ಾ": "aa",
  "ಿ": "i",
  "ೀ": "ee",
  "ು": "u",
  "ೂ": "oo",
  "ೃ": "ru",
  "ೄ": "roo",
  "ೆ": "e",
  "ೇ": "e",
  "ೈ": "ai",
  "ೊ": "o",
  "ೋ": "o",
  "ೌ": "au",
};

const KANNADA_MODIFIERS: Record<string, string> = {
  "ಂ": "m",
  "ಃ": "ha",
  "ಁ": "n",
};

const KANNADA_DIGITS: Record<string, string> = {
  "೦": "0",
  "೧": "1",
  "೨": "2",
  "೩": "3",
  "೪": "4",
  "೫": "5",
  "೬": "6",
  "೭": "7",
  "೮": "8",
  "೯": "9",
};

const KANNADA_VIRAMA = "್";
const KANNADA_NUKTA = "಼";

const DEVANAGARI_INDEPENDENT_VOWELS: Record<string, string> = {
  "अ": "a",
  "आ": "aa",
  "इ": "i",
  "ई": "ee",
  "उ": "u",
  "ऊ": "oo",
  "ऋ": "ri",
  "ए": "e",
  "ऐ": "ai",
  "ओ": "o",
  "औ": "au",
  "ऑ": "o",
  "ऍ": "e",
};

const DEVANAGARI_CONSONANTS: Record<string, string> = {
  "क": "k",
  "ख": "kh",
  "ग": "g",
  "घ": "gh",
  "ङ": "ng",
  "च": "ch",
  "छ": "chh",
  "ज": "j",
  "झ": "jh",
  "ञ": "ny",
  "ट": "t",
  "ठ": "th",
  "ड": "d",
  "ढ": "dh",
  "ण": "n",
  "त": "t",
  "थ": "th",
  "द": "d",
  "ध": "dh",
  "न": "n",
  "प": "p",
  "फ": "ph",
  "ब": "b",
  "भ": "bh",
  "म": "m",
  "य": "y",
  "र": "r",
  "ल": "l",
  "ळ": "l",
  "व": "v",
  "श": "sh",
  "ष": "sh",
  "स": "s",
  "ह": "h",
};

const DEVANAGARI_MATRAS: Record<string, string> = {
  "ा": "aa",
  "ि": "i",
  "ी": "ee",
  "ु": "u",
  "ू": "oo",
  "ृ": "ri",
  "े": "e",
  "ै": "ai",
  "ो": "o",
  "ौ": "au",
  "ॉ": "o",
  "ॅ": "e",
};

const DEVANAGARI_MODIFIERS: Record<string, string> = {
  "ं": "n",
  "ँ": "n",
  "ः": "ha",
};

const DEVANAGARI_DIGITS: Record<string, string> = {
  "०": "0",
  "१": "1",
  "२": "2",
  "३": "3",
  "४": "4",
  "५": "5",
  "६": "6",
  "७": "7",
  "८": "8",
  "९": "9",
};

const DEVANAGARI_VIRAMA = "्";
const DEVANAGARI_NUKTA = "़";

/** Return true when text contains at least one Kannada script codepoint. */
export function containsKannada(text: string): boolean {
  return KANNADA_CHAR_RE.test(text);
}

/** Return true when text contains at least one Devanagari script codepoint. */
export function containsDevanagari(text: string): boolean {
  return DEVANAGARI_CHAR_RE.test(text);
}

/**
 * Convert Kannada Unicode text into readable syllable phonetics so browser TTS
 * without an installed `kn-IN` voice (and visual pronunciation lines) can read
 * Kannada words clearly aloud.
 */
export function transliterateKannada(text: string): string {
  if (!containsKannada(text)) return text;

  const chars = Array.from(text);
  let out = "";

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];

    if (ch in KANNADA_DIGITS) {
      out += KANNADA_DIGITS[ch];
      continue;
    }

    if (ch in KANNADA_INDEPENDENT_VOWELS) {
      out += KANNADA_INDEPENDENT_VOWELS[ch];
      continue;
    }

    if (ch in KANNADA_MODIFIERS) {
      out += KANNADA_MODIFIERS[ch];
      continue;
    }

    if (ch in KANNADA_CONSONANTS) {
      const base = KANNADA_CONSONANTS[ch];
      let next = chars[i + 1];

      if (next === KANNADA_NUKTA) {
        i += 1;
        next = chars[i + 1];
      }

      if (next === KANNADA_VIRAMA) {
        out += base;
        i += 1;
      } else if (next && next in KANNADA_MATRAS) {
        out += base + KANNADA_MATRAS[next];
        i += 1;
      } else {
        out += `${base}a`;
      }
      continue;
    }

    if (ch === KANNADA_VIRAMA || ch === KANNADA_NUKTA || ch in KANNADA_MATRAS) {
      continue;
    }

    out += ch;
  }

  return out
    .replace(/m(?=[kgcjtdnpb])/gi, "n")
    .replace(/\s+/g, " ")
    .trim();
}

/** Convert Devanagari (Hindi / Marathi) script into readable English phonetics. */
export function transliterateDevanagari(text: string): string {
  if (!containsDevanagari(text)) return text;

  const chars = Array.from(text);
  let out = "";

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];

    if (ch in DEVANAGARI_DIGITS) {
      out += DEVANAGARI_DIGITS[ch];
      continue;
    }

    if (ch in DEVANAGARI_INDEPENDENT_VOWELS) {
      out += DEVANAGARI_INDEPENDENT_VOWELS[ch];
      continue;
    }

    if (ch in DEVANAGARI_MODIFIERS) {
      out += DEVANAGARI_MODIFIERS[ch];
      continue;
    }

    if (ch in DEVANAGARI_CONSONANTS) {
      const base = DEVANAGARI_CONSONANTS[ch];
      let next = chars[i + 1];

      if (next === DEVANAGARI_NUKTA) {
        i += 1;
        next = chars[i + 1];
      }

      if (next === DEVANAGARI_VIRAMA) {
        out += base;
        i += 1;
      } else if (next && next in DEVANAGARI_MATRAS) {
        out += base + DEVANAGARI_MATRAS[next];
        i += 1;
      } else {
        // Word-final inherent schwa deletion keeps Hindi/Marathi sounding natural.
        const isWordEnd = !next || /[\s.,?!।]/.test(next);
        out += isWordEnd ? base : `${base}a`;
      }
      continue;
    }

    if (
      ch === DEVANAGARI_VIRAMA ||
      ch === DEVANAGARI_NUKTA ||
      ch in DEVANAGARI_MATRAS
    ) {
      continue;
    }

    out += ch;
  }

  return out.replace(/\s+/g, " ").trim();
}

export interface PhraseEntry {
  en: string;
  kn: { script: string; pronunciation: string };
  hi: { script: string; pronunciation: string };
  mr: { script: string; pronunciation: string };
  aliases?: string[];
}

const OFFLINE_PHRASEBOOK: PhraseEntry[] = [
  {
    en: "Hello, how are you?",
    kn: { script: "ನಮಸ್ಕಾರ, ನೀವು ಹೇಗಿದ್ದೀರಿ?", pronunciation: "namaskaara, neevu hegiddiri?" },
    hi: { script: "नमस्ते, आप कैसे हैं?", pronunciation: "namaste, aap kaise hain?" },
    mr: { script: "नमस्कार, तुम्ही कसे आहात?", pronunciation: "namaskaar, tumhi kase aahaat?" },
    aliases: ["hello how are you", "hi how are you", "hey how are you", "ನಮಸ್ಕಾರ ನೀವು ಹೇಗಿದ್ದೀರಿ"],
  },
  {
    en: "Hello, I am fine",
    kn: { script: "ನಮಸ್ಕಾರ, ನಾನು ಚೆನ್ನಾಗಿದ್ದೇನೆ", pronunciation: "namaskaara, naanu chennaagiddene" },
    hi: { script: "नमस्ते, मैं ठीक हूँ", pronunciation: "namaste, main theek hoon" },
    mr: { script: "नमस्कार, मी ठीक आहे", pronunciation: "namaskaar, mi theek aahe" },
    aliases: ["hi i am fine", "namaskara nanu chennagiddene", "ನಮಸ್ಕಾರ ನಾನು ಚೆನ್ನಾಗಿದ್ದೇನೆ"],
  },
  {
    en: "Hello",
    kn: { script: "ನಮಸ್ಕಾರ", pronunciation: "namaskaara" },
    hi: { script: "नमस्ते", pronunciation: "namaste" },
    mr: { script: "नमस्कार", pronunciation: "namaskaar" },
    aliases: ["hi", "hey", "namaste", "namaskara", "namaskaara", "namaskaar"],
  },
  {
    en: "How are you?",
    kn: { script: "ನೀವು ಹೇಗಿದ್ದೀರಿ?", pronunciation: "neevu hegiddiri?" },
    hi: { script: "आप कैसे हैं?", pronunciation: "aap kaise hain?" },
    mr: { script: "तुम्ही कसे आहात?", pronunciation: "tumhi kase aahaat?" },
    aliases: ["how r u", "how are u", "how are you doing", "how are you doing today", "hegiddiri", "neevu hegiddiri", "aap kaise hain", "tumhi kase aahat"],
  },
  {
    en: "I am fine",
    kn: { script: "ನಾನು ಚೆನ್ನಾಗಿದ್ದೇನೆ", pronunciation: "naanu chennaagiddene" },
    hi: { script: "मैं ठीक हूँ", pronunciation: "main theek hoon" },
    mr: { script: "मी ठीक आहे", pronunciation: "mi theek aahe" },
    aliases: ["i am good", "im fine", "i'm fine", "fine", "i am doing well", "chennagiddene", "naanu chennaagiddene", "main theek hoon"],
  },
  {
    en: "Thank you",
    kn: { script: "ಧನ್ಯವಾದಗಳು", pronunciation: "dhanyavaadagalu" },
    hi: { script: "धन्यवाद", pronunciation: "dhanyavaad" },
    mr: { script: "धन्यवाद", pronunciation: "dhanyavaad" },
    aliases: ["thanks", "thank u", "thank you very much", "dhanyavaadagalu", "dhanyavad", "shukriya"],
  },
  {
    en: "Good morning",
    kn: { script: "ಶುಭೋದಯ", pronunciation: "shubhodaya" },
    hi: { script: "सुप्रभात", pronunciation: "suprabhaat" },
    mr: { script: "सुप्रभात", pronunciation: "suprabhaat" },
    aliases: ["morning", "shubhodaya", "suprabhat"],
  },
  {
    en: "Good afternoon",
    kn: { script: "ಶುಭ ಮಧ್ಯಾಹ್ನ", pronunciation: "shubha madhyaahna" },
    hi: { script: "शुभ दोपहर", pronunciation: "shubh dopahar" },
    mr: { script: "शुभ दुपार", pronunciation: "shubh dupaar" },
    aliases: ["afternoon"],
  },
  {
    en: "Good evening",
    kn: { script: "ಶುಭ ಸಂಜೆ", pronunciation: "shubha sanje" },
    hi: { script: "शुभ संध्या", pronunciation: "shubh sandhyaa" },
    mr: { script: "शुभ संध्याकाळ", pronunciation: "shubh sandhyaakaal" },
    aliases: ["shubha sanje"],
  },
  {
    en: "Good night",
    kn: { script: "ಶುಭ ರಾತ್ರಿ", pronunciation: "shubha raatri" },
    hi: { script: "शुभ रात्रि", pronunciation: "shubh raatri" },
    mr: { script: "शुभ रात्री", pronunciation: "shubh raatri" },
    aliases: ["night", "shubha ratri", "shubh ratri"],
  },
  {
    en: "What is your name?",
    kn: { script: "ನಿಮ್ಮ ಹೆಸರೇನು?", pronunciation: "nimma hesarenu?" },
    hi: { script: "आपका नाम क्या है?", pronunciation: "aapka naam kya hai?" },
    mr: { script: "तुमचं नाव काय आहे?", pronunciation: "tumcha naav kaay aahe?" },
    aliases: ["whats your name", "what's your name", "nimma hesarenu", "aapka naam kya hai"],
  },
  {
    en: "Please help me",
    kn: { script: "ದಯವಿಟ್ಟು ನನಗೆ ಸಹಾಯ ಮಾಡಿ", pronunciation: "dayavittu nanage sahaaya maadi" },
    hi: { script: "कृपया मेरी मदद कीजिए", pronunciation: "kripaya meri madad kijiye" },
    mr: { script: "कृपया मला मदत करा", pronunciation: "krupaya malaa madat karaa" },
    aliases: ["help", "help me", "please help", "sahaya madi", "madad kijiye", "madat kara"],
  },
  {
    en: "Please give me water",
    kn: { script: "ದಯವಿಟ್ಟು ನನಗೆ ನೀರು ಕೊಡಿ", pronunciation: "dayavittu nanage neeru kodi" },
    hi: { script: "कृपया मुझे पानी दीजिए", pronunciation: "kripaya mujhe paani dijiye" },
    mr: { script: "कृपया मला पाणी द्या", pronunciation: "krupaya malaa paani dyaa" },
    aliases: ["water", "i need water", "give me water", "neeru kodi", "paani dijiye", "paani dya"],
  },
  {
    en: "Yes",
    kn: { script: "ಹೌದು", pronunciation: "haudu" },
    hi: { script: "हाँ", pronunciation: "haan" },
    mr: { script: "हो", pronunciation: "ho" },
    aliases: ["haudu", "haan", "yeah"],
  },
  {
    en: "No",
    kn: { script: "ಇಲ್ಲ", pronunciation: "illa" },
    hi: { script: "नहीं", pronunciation: "nahin" },
    mr: { script: "नाही", pronunciation: "naahi" },
    aliases: ["illa", "nahin", "naahi", "nope"],
  },
  {
    en: "Sorry",
    kn: { script: "ಕ್ಷಮಿಸಿ", pronunciation: "kshamisi" },
    hi: { script: "माफ़ कीजिए", pronunciation: "maaf kijiye" },
    mr: { script: "माफ करा", pronunciation: "maaf karaa" },
    aliases: ["excuse me", "i am sorry", "kshamisi", "maaf kijiye", "maaf kara"],
  },
  {
    en: "Welcome",
    kn: { script: "ಸುಸ್ವಾಗತ", pronunciation: "susvaagata" },
    hi: { script: "स्वागत है", pronunciation: "svaagat hai" },
    mr: { script: "स्वागत आहे", pronunciation: "svaagat aahe" },
    aliases: ["you are welcome", "you're welcome", "suswagata", "swagat hai"],
  },
  {
    en: "Please speak slowly",
    kn: { script: "ದಯವಿಟ್ಟು ನಿಧಾನವಾಗಿ ಮಾತನಾಡಿ", pronunciation: "dayavittu nidhaanavaagi maatanaadi" },
    hi: { script: "कृपया धीरे बोलिए", pronunciation: "kripaya dheere boliye" },
    mr: { script: "कृपया हळू बोला", pronunciation: "krupaya haloo bolaa" },
    aliases: ["speak slowly", "nidhanavagi matanadi", "dheere boliye"],
  },
  {
    en: "I don't understand",
    kn: { script: "ನನಗೆ ಅರ್ಥವಾಗಲಿಲ್ಲ", pronunciation: "nanage arthavaagalilla" },
    hi: { script: "मुझे समझ नहीं आया", pronunciation: "mujhe samajh nahin aaya" },
    mr: { script: "मला समजले नाही", pronunciation: "malaa samajle naahi" },
    aliases: ["i do not understand", "dont understand", "didn't understand", "arthavagalilla"],
  },
  {
    en: "How much is this?",
    kn: { script: "ಇದರ ಬೆಲೆ ಎಷ್ಟು?", pronunciation: "idara bele eshtu?" },
    hi: { script: "यह कितने का है?", pronunciation: "yah kitne ka hai?" },
    mr: { script: "हे कितीला आहे?", pronunciation: "he kitila aahe?" },
    aliases: ["how much", "idara bele eshtu", "kitne ka hai"],
  },
  {
    en: "Where is the hospital?",
    kn: { script: "ಆಸ್ಪತ್ರೆ ಎಲ್ಲಿದೆ?", pronunciation: "aaspatre ellide?" },
    hi: { script: "अस्पताल कहाँ है?", pronunciation: "aspataal kahaan hai?" },
    mr: { script: "रुग्णालय कुठे आहे?", pronunciation: "rugnaalay kuthe aahe?" },
    aliases: ["hospital", "aaspatre ellide"],
  },
  {
    en: "Take care",
    kn: { script: "ಜಾಗ್ರತೆ ವಹಿಸಿ", pronunciation: "jaagrate vahisi" },
    hi: { script: "अपना ध्यान रखिए", pronunciation: "apna dhyaan rakhiye" },
    mr: { script: "काळजी घ्या", pronunciation: "kaalji ghyaa" },
    aliases: ["bye", "goodbye", "see you", "see you later", "kaalji ghya"],
  },
  {
    en: "I love you",
    kn: { script: "ನಾನು ನಿನ್ನನ್ನು ಪ್ರೀತಿಸುತ್ತೇನೆ", pronunciation: "naanu ninnannu preetisuttene" },
    hi: { script: "मैं तुमसे प्यार करता हूँ", pronunciation: "main tumse pyaar kartaa hoon" },
    mr: { script: "माझं तुझ्यावर प्रेम आहे", pronunciation: "maajha tujhyaavar prem aahe" },
  },
  {
    en: "Where are you going?",
    kn: { script: "ನೀವು ಎಲ್ಲಿಗೆ ಹೋಗುತ್ತಿದ್ದೀರಿ?", pronunciation: "neevu ellige hoguttiddiri?" },
    hi: { script: "आप कहाँ जा रहे हैं?", pronunciation: "aap kahaan jaa rahe hain?" },
    mr: { script: "तुम्ही कुठे जात आहात?", pronunciation: "tumhi kuthe jaat aahaat?" },
    aliases: ["neevu ellige hoguttiddiri"],
  },
  {
    en: "What happened?",
    kn: { script: "ಏನಾಯಿತು?", pronunciation: "enaayitu?" },
    hi: { script: "क्या हुआ?", pronunciation: "kya hua?" },
    mr: { script: "काय झाले?", pronunciation: "kaay jhaale?" },
    aliases: ["enayitu", "enaayitu", "kya hua"],
  },
  {
    en: "I need medicine",
    kn: { script: "ನನಗೆ ಔಷಧಿ ಬೇಕು", pronunciation: "nanage aushadhi beku" },
    hi: { script: "मुझे दवाई चाहिए", pronunciation: "mujhe dawaai chaahiye" },
    mr: { script: "मला औषध हवे आहे", pronunciation: "malaa aushadh have aahe" },
    aliases: ["medicine", "nanage aushadhi beku"],
  },
  {
    en: "Come here",
    kn: { script: "ಇಲ್ಲಿಗೆ ಬನ್ನಿ", pronunciation: "illige banni" },
    hi: { script: "यहाँ आइए", pronunciation: "yahaan aaiye" },
    mr: { script: "इकडे या", pronunciation: "ikade yaa" },
    aliases: ["illige banni"],
  },
  {
    en: "Wait a moment",
    kn: { script: "ಸ್ವಲ್ಪ ತಾಳಿ", pronunciation: "swalpa taali" },
    hi: { script: "ज़रा रुकिए", pronunciation: "zaraa rukiye" },
    mr: { script: "जरा थांबा", pronunciation: "jaraa thaambaa" },
    aliases: ["wait", "please wait", "one moment", "swalpa taali"],
  },
  {
    en: "Very good",
    kn: { script: "ತುಂಬಾ ಚೆನ್ನಾಗಿದೆ", pronunciation: "tumbaa chennaagide" },
    hi: { script: "बहुत अच्छा", pronunciation: "bahut achhaa" },
    mr: { script: "खूप छान", pronunciation: "khoop chhaan" },
    aliases: ["good", "tumba chennagide", "bahut achha", "khoop chhan"],
  },
  {
    en: "What are you doing?",
    kn: { script: "ನೀವು ಏನು ಮಾಡುತ್ತಿದ್ದೀರಿ?", pronunciation: "neevu enu maaduttiddiri?" },
    hi: { script: "आप क्या कर रहे हैं?", pronunciation: "aap kya kar rahe hain?" },
    mr: { script: "तुम्ही काय करत आहात?", pronunciation: "tumhi kaay karat aahaat?" },
    aliases: ["what r u doing", "neevu enu maduttiddiri"],
  },
  {
    en: "Did you eat?",
    kn: { script: "ನೀವು ಊಟ ಮಾಡಿದಿರಾ?", pronunciation: "neevu oota maadidiraa?" },
    hi: { script: "क्या आपने खाना खाया?", pronunciation: "kya aapne khaanaa khaayaa?" },
    mr: { script: "तुम्ही जेवलात का?", pronunciation: "tumhi jevlaat kaa?" },
    aliases: ["have you eaten", "did you have food", "oota aayta", "neevu oota madidira"],
  },
  {
    en: "I want to go home",
    kn: { script: "ನಾನು ಮನೆಗೆ ಹೋಗಬೇಕು", pronunciation: "naanu manege hogabeku" },
    hi: { script: "मुझे घर जाना है", pronunciation: "mujhe ghar jaanaa hai" },
    mr: { script: "मला घरी जायचे आहे", pronunciation: "malaa ghari jaayche aahe" },
    aliases: ["go home", "manege hogabeku"],
  },
  {
    en: "What is the time?",
    kn: { script: "ಈಗ ಸಮಯ ಎಷ್ಟು?", pronunciation: "eega samaya eshtu?" },
    hi: { script: "अभी क्या समय हुआ है?", pronunciation: "abhi kya samay hua hai?" },
    mr: { script: "आता किती वाजले आहेत?", pronunciation: "aataa kiti vaajle aahet?" },
    aliases: ["what time is it", "time please", "samaya eshtu"],
  },
];

const OFFLINE_WORD_MAP: Record<string, { kn: string; hi: string; mr: string }> = {
  i: { kn: "ನಾನು", hi: "मैं", mr: "मी" },
  you: { kn: "ನೀವು", hi: "आप", mr: "तुम्ही" },
  we: { kn: "ನಾವು", hi: "हम", mr: "आम्ही" },
  today: { kn: "ಇಂದು", hi: "आज", mr: "आज" },
  tomorrow: { kn: "ನಾಳೆ", hi: "कल", mr: "उद्या" },
  yesterday: { kn: "ನಿನ್ನೆ", hi: "कल", mr: "काल" },
  here: { kn: "ಇಲ್ಲಿ", hi: "यहाँ", mr: "इथे" },
  there: { kn: "ಅಲ್ಲಿ", hi: "वहाँ", mr: "तिथे" },
  home: { kn: "ಮನೆ", hi: "घर", mr: "घर" },
  water: { kn: "ನೀರು", hi: "पानी", mr: "पाणी" },
  food: { kn: "ಊಟ", hi: "खाना", mr: "जेवण" },
  please: { kn: "ದಯವಿಟ್ಟು", hi: "कृपया", mr: "कृपया" },
  happy: { kn: "ಸಂತೋಷ", hi: "खुश", mr: "आनंदी" },
  morning: { kn: "ಬೆಳಿಗ್ಗೆ", hi: "सुबह", mr: "सकाळ" },
  night: { kn: "ರಾತ್ರಿ", hi: "रात", mr: "रात्र" },
  friend: { kn: "ಸ್ನೇಹಿತ", hi: "दोस्त", mr: "मित्र" },
  family: { kn: "ಕುಟುಂಬ", hi: "परिवार", mr: "कुटुंब" },
  help: { kn: "ಸಹಾಯ", hi: "मदद", mr: "मदत" },
  name: { kn: "ಹೆಸರು", hi: "नाम", mr: "नाव" },
  where: { kn: "ಎಲ್ಲಿ", hi: "कहाँ", mr: "कुठे" },
  what: { kn: "ಏನು", hi: "क्या", mr: "काय" },
  why: { kn: "ಏಕೆ", hi: "क्यों", mr: "का" },
  when: { kn: "ಯಾವಾಗ", hi: "कब", mr: "केव्हा" },
  now: { kn: "ಈಗ", hi: "अभी", mr: "आता" },
};

function normalizeForLookup(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[?.!,।|'"“”‘’]+/g, "")
    .replace(/\s+/g, " ");
}

function stripScriptPunctuation(value: string): string {
  return value.trim().replace(/[?.!,।|]+/g, "").replace(/\s+/g, " ");
}

function matchesEntry(entry: PhraseEntry, normalizedQuery: string, rawStripped: string): boolean {
  if (normalizeForLookup(entry.en) === normalizedQuery) return true;
  if (entry.aliases?.some((alias) => normalizeForLookup(alias) === normalizedQuery)) return true;

  const scripts = [entry.kn.script, entry.hi.script, entry.mr.script];
  for (const script of scripts) {
    if (stripScriptPunctuation(script) === rawStripped) return true;
  }

  const pronunciations = [
    entry.kn.pronunciation,
    entry.hi.pronunciation,
    entry.mr.pronunciation,
  ];
  return pronunciations.some((p) => normalizeForLookup(p) === normalizedQuery);
}

/**
 * Strip natural phrasing wrappers like "translate how are you to kannada" or
 * "Translate from English to Kannada: ..." so local lookup receives the clean phrase.
 */
export function stripTranslationCommandWrappers(raw: string): string {
  let cleaned = raw.trim();
  const patterns = [
    /^translate\s+(?:from\s+[^:]+?\s+to\s+[^:]+?|to\s+[^:]+?)\s*:\s*(.+)$/i,
    /^(?:please\s+)?(?:translate|convert|say)\s+["']?(.+?)["']?\s+(?:to|in|into)\s+(?:english|kannada|hindi|marathi|hinglish)[?.!]*$/i,
    /^(?:how\s+(?:do\s+(?:i|you)\s+say|to\s+say))\s+["']?(.+?)["']?\s+(?:in|into|to)\s+(?:english|kannada|hindi|marathi|hinglish)[?.!]*$/i,
    /^what\s+is\s+["']?(.+?)["']?\s+(?:in|into)\s+(?:english|kannada|hindi|marathi|hinglish)[?.!]*$/i,
  ];
  for (const re of patterns) {
    const match = cleaned.match(re);
    if (match?.[1]) {
      cleaned = match[1].trim();
      break;
    }
  }
  return cleaned.replace(/^["']|["']$/g, "").trim();
}

export interface OfflineTranslationResult {
  translated: string;
  pronunciation?: string;
  formattedReply: string;
}

function buildTargetPronunciation(
  translated: string,
  targetLang: VoiceLangCode | "custom",
): string | undefined {
  if (targetLang === "en" || targetLang === "hinglish") {
    return undefined;
  }
  if (containsKannada(translated)) {
    return transliterateKannada(translated);
  }
  if (containsDevanagari(translated)) {
    return transliterateDevanagari(translated);
  }
  return undefined;
}

/**
 * Instant zero-API offline translation for common phrases across
 * English, Kannada, Hindi, and Marathi (plus Kannada script read-aloud /
 * Romanization). Returns `null` when an open-ended phrase needs free translation.
 */
export function translateOffline(
  rawText: string,
  _sourceLang: VoiceLangCode,
  targetLang: VoiceLangCode,
): OfflineTranslationResult | null {
  const cleanedInput = stripTranslationCommandWrappers(rawText);
  if (!cleanedInput) return null;

  const normalizedQuery = normalizeForLookup(cleanedInput);
  const rawStripped = stripScriptPunctuation(cleanedInput);

  const matched = OFFLINE_PHRASEBOOK.find((entry) =>
    matchesEntry(entry, normalizedQuery, rawStripped),
  );

  if (matched) {
    if (targetLang === "en" || targetLang === "hinglish") {
      return {
        translated: matched.en,
        formattedReply: matched.en,
      };
    }
    const targetEntry = matched[targetLang];
    return {
      translated: targetEntry.script,
      pronunciation: targetEntry.pronunciation,
      formattedReply: `${targetEntry.script}\nPronunciation: ${targetEntry.pronunciation}`,
    };
  }

  // Direct Kannada input when translating to English/Hinglish
  if (containsKannada(cleanedInput) && (targetLang === "en" || targetLang === "hinglish")) {
    const phonetic = transliterateKannada(cleanedInput);
    if (phonetic && !DEVANAGARI_CHAR_RE.test(phonetic)) {
      return {
        translated: phonetic,
        pronunciation: phonetic,
        formattedReply: `${cleanedInput}\nPronunciation: ${phonetic}`,
      };
    }
  }

  return null;
}

function toTranslateCode(lang: VoiceLangCode, customTargetName?: string): string {
  if (customTargetName && customTargetName.trim()) {
    const map: Record<string, string> = {
      spanish: "es",
      french: "fr",
      german: "de",
      tamil: "ta",
      telugu: "te",
      malayalam: "ml",
      gujarati: "gu",
      punjabi: "pa",
      bengali: "bn",
      urdu: "ur",
      japanese: "ja",
      korean: "ko",
      chinese: "zh-CN",
      arabic: "ar",
      italian: "it",
      portuguese: "pt",
    };
    const key = customTargetName.trim().toLowerCase();
    return map[key] ?? key.slice(0, 2);
  }
  return lang === "hinglish" ? "en" : lang;
}

function offlineWordFallback(
  phrase: string,
  targetLang: VoiceLangCode,
): OfflineTranslationResult {
  if (targetLang === "en" || targetLang === "hinglish") {
    const englishWords = phrase
      .split(/\s+/)
      .map((token) => {
        const cleanTok = stripScriptPunctuation(token);
        const found = OFFLINE_PHRASEBOOK.find(
          (entry) =>
            stripScriptPunctuation(entry.kn.script) === cleanTok ||
            stripScriptPunctuation(entry.hi.script) === cleanTok ||
            stripScriptPunctuation(entry.mr.script) === cleanTok,
        );
        if (found) return found.en;
        for (const [enWord, scripts] of Object.entries(OFFLINE_WORD_MAP)) {
          if (
            scripts.kn === cleanTok ||
            scripts.hi === cleanTok ||
            scripts.mr === cleanTok
          ) {
            return enWord;
          }
        }
        return containsKannada(token)
          ? transliterateKannada(token)
          : containsDevanagari(token)
            ? transliterateDevanagari(token)
            : token;
      })
      .join(" ");
    return {
      translated: englishWords,
      formattedReply: englishWords,
    };
  }

  const mappedWords = phrase
    .split(/\s+/)
    .map((word) => {
      const key = word.toLowerCase().replace(/[^a-z']/g, "");
      const vocab = OFFLINE_WORD_MAP[key];
      return vocab ? vocab[targetLang] : word;
    })
    .join(" ");

  const pronunciation = buildTargetPronunciation(mappedWords, targetLang);
  return {
    translated: mappedWords,
    pronunciation,
    formattedReply: pronunciation
      ? `${mappedWords}\nPronunciation: ${pronunciation}`
      : mappedWords,
  };
}

/**
 * Translate any phrase without requiring Gemini API or an API key:
 * 1. Instant local phrasebook (`translateOffline`)
 * 2. Free unauthenticated public translation endpoint (`translate.googleapis.com` -> `mymemory`)
 * 3. Local word-by-word offline fallback if the device has no internet access
 */
export async function translateWithoutGeminiApi(
  rawText: string,
  sourceLang: VoiceLangCode,
  targetLang: VoiceLangCode,
  customTargetName?: string,
): Promise<OfflineTranslationResult> {
  const cleanPhrase = stripTranslationCommandWrappers(rawText) || rawText.trim();
  const hasCustomTarget = Boolean(customTargetName && customTargetName.trim());

  if (!hasCustomTarget) {
    const offline = translateOffline(cleanPhrase, sourceLang, targetLang);
    if (offline) {
      return offline;
    }
  }

  const sl = sourceLang === "hinglish" ? "en" : sourceLang;
  const tl = toTranslateCode(targetLang, customTargetName);

  // Free public Google Translate web endpoint (no API key required)
  try {
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), 5000);
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(cleanPhrase)}`;
    const res = await fetch(url, { signal: controller.signal });
    globalThis.clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as unknown[];
      if (Array.isArray(data) && Array.isArray(data[0])) {
        const translated = (data[0] as unknown[][])
          .map((seg) => (Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : ""))
          .join("")
          .trim();
        if (translated) {
          const pron = buildTargetPronunciation(
            translated,
            hasCustomTarget ? "custom" : targetLang,
          );
          return {
            translated,
            pronunciation: pron,
            formattedReply: pron
              ? `${translated}\nPronunciation: ${pron}`
              : translated,
          };
        }
      }
    }
  } catch {
    // Fall through to MyMemory / offline fallback.
  }

  // Secondary free public MyMemory endpoint (no API key required)
  try {
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), 5000);
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(cleanPhrase)}&langpair=${encodeURIComponent(`${sl}|${tl}`)}`;
    const res = await fetch(url, { signal: controller.signal });
    globalThis.clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as {
        responseData?: { translatedText?: string };
      };
      const translated = data.responseData?.translatedText?.trim();
      if (translated) {
        const pron = buildTargetPronunciation(
          translated,
          hasCustomTarget ? "custom" : targetLang,
        );
        return {
          translated,
          pronunciation: pron,
          formattedReply: pron
            ? `${translated}\nPronunciation: ${pron}`
            : translated,
        };
      }
    }
  } catch {
    // Fall through to offline word-by-word composer.
  }

  return offlineWordFallback(cleanPhrase, targetLang);
}

/**
 * Parse a translator message cleanly into just:
 * - `translation`: pure target phrase (strips any legacy filler like "In Kannada, you can say:")
 * - `pronunciation`: clean English phonetic guide for the translated script only
 */
export function parseTranslatorOutput(rawContent: string): {
  translation: string;
  pronunciation: string | null;
} {
  const lines = rawContent
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { translation: "", pronunciation: null };
  }

  let line0 = lines[0];
  let extractedPronunciation: string | null = null;

  // Strip conversational filler if an older saved message was loaded.
  const pronInline = line0.match(
    /(?:You can pronounce it as|Pronounced(?: as)?|Pronunciation\s*:)\s*([^.?]+(?:[.?])?)/i,
  );
  if (pronInline?.[1]) {
    extractedPronunciation = pronInline[1].replace(/[."']+$/g, "").trim();
  }

  line0 = line0
    .replace(
      /^(?:In\s+[A-Za-z]+\s*,?\s*you\s+can\s+say\s*[:\-–]\s*|Translation\s*[:\-–]\s*|You\s+can\s+say\s*[:\-–]?\s*)/i,
      "",
    )
    .replace(/\s*(?:You can pronounce it as|Pronounced as|Pronunciation\s*:).*$/i, "")
    .replace(/\s*Would you like to translate anything else\??$/i, "")
    .trim();

  let explicitPronunciation: string | null = extractedPronunciation;
  for (let i = 1; i < lines.length; i += 1) {
    const pronMatch = lines[i].match(
      /^(?:pronunciation|phonetic|english(?:\s+pronunciation)?|say it as)\s*[:\-–]\s*(.+)$/i,
    );
    if (pronMatch?.[1]) {
      explicitPronunciation = pronMatch[1].trim();
      break;
    }
  }

  if (containsKannada(line0)) {
    const onlyKannadaRuns = line0
      .match(/[\u0C80-\u0CFF0-9\s,?!.]+/g)
      ?.join(" ")
      .replace(/\s+/g, " ")
      .trim();
    const cleanKannada = onlyKannadaRuns || line0;
    const phonetic = explicitPronunciation || transliterateKannada(cleanKannada);
    return {
      translation: cleanKannada,
      pronunciation: phonetic,
    };
  }

  if (containsDevanagari(line0)) {
    const onlyDevanagariRuns = line0
      .match(/[\u0900-\u097F0-9\s,?!.।]+/g)
      ?.join(" ")
      .replace(/\s+/g, " ")
      .trim();
    const cleanDev = onlyDevanagariRuns || line0;
    const phonetic = explicitPronunciation || transliterateDevanagari(cleanDev);
    return {
      translation: cleanDev,
      pronunciation: phonetic,
    };
  }

  return {
    translation: line0 || rawContent.trim(),
    pronunciation: explicitPronunciation,
  };
}
