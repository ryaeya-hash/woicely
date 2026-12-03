export interface FluenciaLanguage {
  code: string;
  name: string;
  speechLocale?: string;
  rtl?: boolean;
  nonLatin?: boolean;
}

export const AUTO_DETECT_CODE = "auto";

/**
 * Complete catalog of all 249 supported languages in Fluencia (plus Detect language).
 * Codes match standard ISO / Google Translate codes so online & offline pipelines align.
 */
export const ALL_FLUENCIA_LANGUAGES: readonly FluenciaLanguage[] = [
  { code: "ab", name: "Abkhaz", nonLatin: true },
  { code: "ace", name: "Acehnese" },
  { code: "ach", name: "Acholi" },
  { code: "aa", name: "Afar" },
  { code: "af", name: "Afrikaans", speechLocale: "af-ZA" },
  { code: "sq", name: "Albanian", speechLocale: "sq-AL" },
  { code: "alz", name: "Alur" },
  { code: "am", name: "Amharic", speechLocale: "am-ET", nonLatin: true },
  { code: "ar", name: "Arabic", speechLocale: "ar-SA", rtl: true, nonLatin: true },
  { code: "hy", name: "Armenian", speechLocale: "hy-AM", nonLatin: true },
  { code: "as", name: "Assamese", nonLatin: true },
  { code: "av", name: "Avar", nonLatin: true },
  { code: "awa", name: "Awadhi", nonLatin: true },
  { code: "ay", name: "Aymara" },
  { code: "az", name: "Azerbaijani", speechLocale: "az-AZ" },
  { code: "ban", name: "Balinese" },
  { code: "bal", name: "Baluchi", rtl: true, nonLatin: true },
  { code: "bm", name: "Bambara" },
  { code: "bci", name: "Baoulé" },
  { code: "ba", name: "Bashkir", nonLatin: true },
  { code: "eu", name: "Basque", speechLocale: "eu-ES" },
  { code: "btx", name: "Batak Karo" },
  { code: "bts", name: "Batak Simalungun" },
  { code: "bbc", name: "Batak Toba" },
  { code: "be", name: "Belarusian", nonLatin: true },
  { code: "bem", name: "Bemba" },
  { code: "bn", name: "Bengali", speechLocale: "bn-IN", nonLatin: true },
  { code: "bew", name: "Betawi" },
  { code: "bho", name: "Bhojpuri", nonLatin: true },
  { code: "bik", name: "Bikol" },
  { code: "bs", name: "Bosnian", speechLocale: "bs-BA" },
  { code: "br", name: "Breton" },
  { code: "bg", name: "Bulgarian", speechLocale: "bg-BG", nonLatin: true },
  { code: "bua", name: "Buryat", nonLatin: true },
  { code: "yue", name: "Cantonese", speechLocale: "zh-HK", nonLatin: true },
  { code: "ca", name: "Catalan", speechLocale: "ca-ES" },
  { code: "ceb", name: "Cebuano" },
  { code: "ch", name: "Chamorro" },
  { code: "ce", name: "Chechen", nonLatin: true },
  { code: "ny", name: "Chichewa" },
  { code: "zh-CN", name: "Chinese (Simplified)", speechLocale: "zh-CN", nonLatin: true },
  { code: "zh-TW", name: "Chinese (Traditional)", speechLocale: "zh-TW", nonLatin: true },
  { code: "chk", name: "Chuukese" },
  { code: "cv", name: "Chuvash", nonLatin: true },
  { code: "co", name: "Corsican" },
  { code: "crh-Cyrl", name: "Crimean Tatar (Cyrillic)", nonLatin: true },
  { code: "crh", name: "Crimean Tatar (Latin)" },
  { code: "hr", name: "Croatian", speechLocale: "hr-HR" },
  { code: "cs", name: "Czech", speechLocale: "cs-CZ" },
  { code: "da", name: "Danish", speechLocale: "da-DK" },
  { code: "fa-AF", name: "Dari", rtl: true, nonLatin: true },
  { code: "dv", name: "Dhivehi", rtl: true, nonLatin: true },
  { code: "din", name: "Dinka" },
  { code: "doi", name: "Dogri", nonLatin: true },
  { code: "dov", name: "Dombe" },
  { code: "nl", name: "Dutch", speechLocale: "nl-NL" },
  { code: "dyu", name: "Dyula" },
  { code: "dz", name: "Dzongkha", nonLatin: true },
  { code: "en", name: "English", speechLocale: "en-US" },
  { code: "eo", name: "Esperanto" },
  { code: "et", name: "Estonian", speechLocale: "et-EE" },
  { code: "ee", name: "Ewe" },
  { code: "fo", name: "Faroese" },
  { code: "fj", name: "Fijian" },
  { code: "tl", name: "Filipino", speechLocale: "fil-PH" },
  { code: "fi", name: "Finnish", speechLocale: "fi-FI" },
  { code: "fon", name: "Fon" },
  { code: "fr", name: "French", speechLocale: "fr-FR" },
  { code: "fr-CA", name: "French (Canada)", speechLocale: "fr-CA" },
  { code: "fy", name: "Frisian" },
  { code: "fur", name: "Friulian" },
  { code: "ff", name: "Fulani" },
  { code: "gaa", name: "Ga" },
  { code: "gl", name: "Galician", speechLocale: "gl-ES" },
  { code: "ka", name: "Georgian", speechLocale: "ka-GE", nonLatin: true },
  { code: "de", name: "German", speechLocale: "de-DE" },
  { code: "el", name: "Greek", speechLocale: "el-GR", nonLatin: true },
  { code: "gn", name: "Guarani" },
  { code: "gu", name: "Gujarati", speechLocale: "gu-IN", nonLatin: true },
  { code: "ht", name: "Haitian Creole" },
  { code: "cnh", name: "Hakha Chin" },
  { code: "ha", name: "Hausa" },
  { code: "haw", name: "Hawaiian" },
  { code: "iw", name: "Hebrew", speechLocale: "he-IL", rtl: true, nonLatin: true },
  { code: "hil", name: "Hiligaynon" },
  { code: "hi", name: "Hindi", speechLocale: "hi-IN", nonLatin: true },
  { code: "hmn", name: "Hmong" },
  { code: "hu", name: "Hungarian", speechLocale: "hu-HU" },
  { code: "hrx", name: "Hunsrik" },
  { code: "iba", name: "Iban" },
  { code: "is", name: "Icelandic", speechLocale: "is-IS" },
  { code: "ig", name: "Igbo" },
  { code: "ilo", name: "Ilocano" },
  { code: "id", name: "Indonesian", speechLocale: "id-ID" },
  { code: "iu-Latn", name: "Inuktut (Latin)" },
  { code: "iu", name: "Inuktut (Syllabics)", nonLatin: true },
  { code: "ga", name: "Irish", speechLocale: "ga-IE" },
  { code: "it", name: "Italian", speechLocale: "it-IT" },
  { code: "jam", name: "Jamaican Patois" },
  { code: "ja", name: "Japanese", speechLocale: "ja-JP", nonLatin: true },
  { code: "jw", name: "Javanese" },
  { code: "kac", name: "Jingpo" },
  { code: "kl", name: "Kalaallisut" },
  { code: "kn", name: "Kannada", speechLocale: "kn-IN", nonLatin: true },
  { code: "kr", name: "Kanuri" },
  { code: "pam", name: "Kapampangan" },
  { code: "kk", name: "Kazakh", nonLatin: true },
  { code: "kha", name: "Khasi" },
  { code: "km", name: "Khmer", speechLocale: "km-KH", nonLatin: true },
  { code: "cgg", name: "Kiga" },
  { code: "kg", name: "Kikongo" },
  { code: "rw", name: "Kinyarwanda" },
  { code: "ktu", name: "Kituba" },
  { code: "trp", name: "Kokborok" },
  { code: "kv", name: "Komi", nonLatin: true },
  { code: "gom", name: "Konkani", nonLatin: true },
  { code: "ko", name: "Korean", speechLocale: "ko-KR", nonLatin: true },
  { code: "kri", name: "Krio" },
  { code: "ku", name: "Kurdish (Kurmanji)" },
  { code: "ckb", name: "Kurdish (Sorani)", rtl: true, nonLatin: true },
  { code: "ky", name: "Kyrgyz", nonLatin: true },
  { code: "lo", name: "Lao", speechLocale: "lo-LA", nonLatin: true },
  { code: "ltg", name: "Latgalian" },
  { code: "la", name: "Latin" },
  { code: "lv", name: "Latvian", speechLocale: "lv-LV" },
  { code: "lij", name: "Ligurian" },
  { code: "li", name: "Limburgish" },
  { code: "ln", name: "Lingala" },
  { code: "lt", name: "Lithuanian", speechLocale: "lt-LT" },
  { code: "lmo", name: "Lombard" },
  { code: "lg", name: "Luganda" },
  { code: "luo", name: "Luo" },
  { code: "lb", name: "Luxembourgish" },
  { code: "mk", name: "Macedonian", speechLocale: "mk-MK", nonLatin: true },
  { code: "mad", name: "Madurese" },
  { code: "mai", name: "Maithili", nonLatin: true },
  { code: "mak", name: "Makassar" },
  { code: "mg", name: "Malagasy" },
  { code: "ms", name: "Malay", speechLocale: "ms-MY" },
  { code: "ms-Arab", name: "Malay (Jawi)", rtl: true, nonLatin: true },
  { code: "ml", name: "Malayalam", speechLocale: "ml-IN", nonLatin: true },
  { code: "mt", name: "Maltese" },
  { code: "mam", name: "Mam" },
  { code: "gv", name: "Manx" },
  { code: "mi", name: "Maori" },
  { code: "mr", name: "Marathi", speechLocale: "mr-IN", nonLatin: true },
  { code: "mh", name: "Marshallese" },
  { code: "mwr", name: "Marwadi", nonLatin: true },
  { code: "mfe", name: "Mauritian Creole" },
  { code: "chm", name: "Meadow Mari", nonLatin: true },
  { code: "mni-Mtei", name: "Meiteilon (Manipuri)", nonLatin: true },
  { code: "min", name: "Minang" },
  { code: "lus", name: "Mizo" },
  { code: "mn", name: "Mongolian", nonLatin: true },
  { code: "my", name: "Myanmar (Burmese)", speechLocale: "my-MM", nonLatin: true },
  { code: "nhe", name: "Nahuatl (Eastern Huasteca)" },
  { code: "ndc-ZW", name: "Ndau" },
  { code: "nr", name: "Ndebele (South)" },
  { code: "new", name: "Nepalbhasa (Newari)", nonLatin: true },
  { code: "ne", name: "Nepali", speechLocale: "ne-NP", nonLatin: true },
  { code: "bm-Nkoo", name: "NKo", rtl: true, nonLatin: true },
  { code: "no", name: "Norwegian", speechLocale: "nb-NO" },
  { code: "nus", name: "Nuer" },
  { code: "oc", name: "Occitan" },
  { code: "or", name: "Odia (Oriya)", nonLatin: true },
  { code: "om", name: "Oromo" },
  { code: "os", name: "Ossetian", nonLatin: true },
  { code: "pag", name: "Pangasinan" },
  { code: "pap", name: "Papiamento" },
  { code: "ps", name: "Pashto", rtl: true, nonLatin: true },
  { code: "fa", name: "Persian", speechLocale: "fa-IR", rtl: true, nonLatin: true },
  { code: "pl", name: "Polish", speechLocale: "pl-PL" },
  { code: "pt", name: "Portuguese (Brazil)", speechLocale: "pt-BR" },
  { code: "pt-PT", name: "Portuguese (Portugal)", speechLocale: "pt-PT" },
  { code: "pa", name: "Punjabi (Gurmukhi)", speechLocale: "pa-IN", nonLatin: true },
  { code: "pa-Arab", name: "Punjabi (Shahmukhi)", rtl: true, nonLatin: true },
  { code: "qu", name: "Quechua" },
  { code: "kek", name: "Qʼeqchiʼ" },
  { code: "rom", name: "Romani" },
  { code: "ro", name: "Romanian", speechLocale: "ro-RO" },
  { code: "rn", name: "Rundi" },
  { code: "ru", name: "Russian", speechLocale: "ru-RU", nonLatin: true },
  { code: "se", name: "Sami (North)" },
  { code: "sm", name: "Samoan" },
  { code: "sg", name: "Sango" },
  { code: "sa", name: "Sanskrit", nonLatin: true },
  { code: "sat-Latn", name: "Santali (Latin)" },
  { code: "sat", name: "Santali (Ol Chiki)", nonLatin: true },
  { code: "gd", name: "Scots Gaelic" },
  { code: "nso", name: "Sepedi" },
  { code: "sr", name: "Serbian", speechLocale: "sr-RS", nonLatin: true },
  { code: "st", name: "Sesotho" },
  { code: "crs", name: "Seychellois Creole" },
  { code: "shn", name: "Shan", nonLatin: true },
  { code: "sn", name: "Shona" },
  { code: "scn", name: "Sicilian" },
  { code: "szl", name: "Silesian" },
  { code: "sd", name: "Sindhi", rtl: true, nonLatin: true },
  { code: "si", name: "Sinhala", speechLocale: "si-LK", nonLatin: true },
  { code: "sk", name: "Slovak", speechLocale: "sk-SK" },
  { code: "sl", name: "Slovenian", speechLocale: "sl-SI" },
  { code: "so", name: "Somali" },
  { code: "es", name: "Spanish", speechLocale: "es-ES" },
  { code: "su", name: "Sundanese" },
  { code: "sus", name: "Susu" },
  { code: "sw", name: "Swahili", speechLocale: "sw-KE" },
  { code: "ss", name: "Swati" },
  { code: "sv", name: "Swedish", speechLocale: "sv-SE" },
  { code: "ty", name: "Tahitian" },
  { code: "tg", name: "Tajik", nonLatin: true },
  { code: "ber-Latn", name: "Tamazight" },
  { code: "ber", name: "Tamazight (Tifinagh)", nonLatin: true },
  { code: "ta", name: "Tamil", speechLocale: "ta-IN", nonLatin: true },
  { code: "tt", name: "Tatar", nonLatin: true },
  { code: "te", name: "Telugu", speechLocale: "te-IN", nonLatin: true },
  { code: "tet", name: "Tetum" },
  { code: "th", name: "Thai", speechLocale: "th-TH", nonLatin: true },
  { code: "bo", name: "Tibetan", nonLatin: true },
  { code: "ti", name: "Tigrinya", nonLatin: true },
  { code: "tiv", name: "Tiv" },
  { code: "tpi", name: "Tok Pisin" },
  { code: "to", name: "Tongan" },
  { code: "lua", name: "Tshiluba" },
  { code: "ts", name: "Tsonga" },
  { code: "tn", name: "Tswana" },
  { code: "tcy", name: "Tulu", nonLatin: true },
  { code: "tum", name: "Tumbuka" },
  { code: "tr", name: "Turkish", speechLocale: "tr-TR" },
  { code: "tk", name: "Turkmen" },
  { code: "tyv", name: "Tuvan", nonLatin: true },
  { code: "ak", name: "Twi" },
  { code: "udm", name: "Udmurt", nonLatin: true },
  { code: "uk", name: "Ukrainian", speechLocale: "uk-UA", nonLatin: true },
  { code: "ur", name: "Urdu", speechLocale: "ur-PK", rtl: true, nonLatin: true },
  { code: "ug", name: "Uyghur", rtl: true, nonLatin: true },
  { code: "uz", name: "Uzbek" },
  { code: "ve", name: "Venda" },
  { code: "vec", name: "Venetian" },
  { code: "vi", name: "Vietnamese", speechLocale: "vi-VN" },
  { code: "war", name: "Waray" },
  { code: "cy", name: "Welsh", speechLocale: "cy-GB" },
  { code: "wo", name: "Wolof" },
  { code: "xh", name: "Xhosa" },
  { code: "sah", name: "Yakut", nonLatin: true },
  { code: "yi", name: "Yiddish", rtl: true, nonLatin: true },
  { code: "yo", name: "Yoruba" },
  { code: "yua", name: "Yucatec Maya" },
  { code: "zap", name: "Zapotec" },
  { code: "zu", name: "Zulu", speechLocale: "zu-ZA" },
] as const;

const LANGUAGE_BY_CODE = new Map<string, FluenciaLanguage>(
  ALL_FLUENCIA_LANGUAGES.map((lang) => [lang.code.toLowerCase(), lang]),
);

export function findFluenciaLanguage(codeOrName: string): FluenciaLanguage | undefined {
  const key = codeOrName.trim().toLowerCase();
  if (!key || key === AUTO_DETECT_CODE) return undefined;
  const byCode = LANGUAGE_BY_CODE.get(key);
  if (byCode) return byCode;
  if (key === "he") return LANGUAGE_BY_CODE.get("iw");
  if (key === "fil") return LANGUAGE_BY_CODE.get("tl");
  if (key === "nb") return LANGUAGE_BY_CODE.get("no");
  if (key === "zh") return LANGUAGE_BY_CODE.get("zh-cn");
  return ALL_FLUENCIA_LANGUAGES.find(
    (lang) => lang.name.toLowerCase() === key || lang.name.toLowerCase().startsWith(`${key} (`),
  );
}

export function getFluenciaLanguageName(code: string): string {
  if (code === AUTO_DETECT_CODE) return "Detect language";
  return findFluenciaLanguage(code)?.name ?? "English";
}

export function getFluenciaSpeechLocale(code: string): string {
  return findFluenciaLanguage(code)?.speechLocale ?? (code === AUTO_DETECT_CODE ? "en-US" : "en-US");
}

export function searchFluenciaLanguages(query: string): FluenciaLanguage[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...ALL_FLUENCIA_LANGUAGES];
  return ALL_FLUENCIA_LANGUAGES.filter(
    (lang) =>
      lang.name.toLowerCase().includes(needle) ||
      lang.code.toLowerCase().includes(needle),
  );
}

/**
 * Offline + instant script and lexical detector covering scripts & common Latin languages
 * inside the Select language dropdown when Detect language is active.
 */
export function detectLanguageFromText(text: string): { code: string; name: string; confidence: number } | null {
  const sample = text.trim();
  if (!sample) return null;

  // Unique Unicode block detectors
  if (/[\u0C80-\u0CFF]/.test(sample)) return { code: "kn", name: "Kannada", confidence: 0.98 };
  if (/[\u0B80-\u0BFF]/.test(sample)) return { code: "ta", name: "Tamil", confidence: 0.98 };
  if (/[\u0C00-\u0C7F]/.test(sample)) return { code: "te", name: "Telugu", confidence: 0.98 };
  if (/[\u0D00-\u0D7F]/.test(sample)) return { code: "ml", name: "Malayalam", confidence: 0.98 };
  if (/[\u0A80-\u0AFF]/.test(sample)) return { code: "gu", name: "Gujarati", confidence: 0.98 };
  if (/[\u0A00-\u0A7F]/.test(sample)) return { code: "pa", name: "Punjabi (Gurmukhi)", confidence: 0.98 };
  if (/[\u0B00-\u0B7F]/.test(sample)) return { code: "or", name: "Odia (Oriya)", confidence: 0.98 };
  if (/[\u0980-\u09FF]/.test(sample)) return { code: "bn", name: "Bengali", confidence: 0.96 };
  if (/[\u0D80-\u0DFF]/.test(sample)) return { code: "si", name: "Sinhala", confidence: 0.98 };
  if (/[\u0E00-\u0E7F]/.test(sample)) return { code: "th", name: "Thai", confidence: 0.98 };
  if (/[\u0E80-\u0EFF]/.test(sample)) return { code: "lo", name: "Lao", confidence: 0.98 };
  if (/[\u1780-\u17FF]/.test(sample)) return { code: "km", name: "Khmer", confidence: 0.98 };
  if (/[\u1000-\u109F]/.test(sample)) return { code: "my", name: "Myanmar (Burmese)", confidence: 0.96 };
  if (/[\u0F00-\u0FFF]/.test(sample)) return { code: "bo", name: "Tibetan", confidence: 0.96 };
  if (/[\u1200-\u137F]/.test(sample)) return { code: "am", name: "Amharic", confidence: 0.94 };
  if (/[\u0530-\u058F]/.test(sample)) return { code: "hy", name: "Armenian", confidence: 0.98 };
  if (/[\u10A0-\u10FF]/.test(sample)) return { code: "ka", name: "Georgian", confidence: 0.98 };
  if (/[\u0370-\u03FF]/.test(sample)) return { code: "el", name: "Greek", confidence: 0.98 };
  if (/[\u0590-\u05FF]/.test(sample)) {
    if (/[ײױ]|דער|די|דאָס|איך|נישט/.test(sample)) return { code: "yi", name: "Yiddish", confidence: 0.92 };
    return { code: "iw", name: "Hebrew", confidence: 0.96 };
  }
  if (/[\uAC00-\uD7AF\u1100-\u11FF]/.test(sample)) return { code: "ko", name: "Korean", confidence: 0.99 };
  if (/[\u3040-\u309F\u30A0-\u30FF]/.test(sample)) return { code: "ja", name: "Japanese", confidence: 0.99 };
  if (/[\u4E00-\u9FFF]/.test(sample)) {
    if (/[們這來個時國學會說]/.test(sample)) return { code: "zh-TW", name: "Chinese (Traditional)", confidence: 0.9 };
    return { code: "zh-CN", name: "Chinese (Simplified)", confidence: 0.92 };
  }
  if (/[\u0780-\u07BF]/.test(sample)) return { code: "dv", name: "Dhivehi", confidence: 0.98 };
  if (/[\u1C50-\u1C7F]/.test(sample)) return { code: "sat", name: "Santali (Ol Chiki)", confidence: 0.98 };
  if (/[\u2D30-\u2D7F]/.test(sample)) return { code: "ber", name: "Tamazight (Tifinagh)", confidence: 0.98 };
  if (/[\u1400-\u167F]/.test(sample)) return { code: "iu", name: "Inuktut (Syllabics)", confidence: 0.98 };
  if (/[\u07C0-\u07FF]/.test(sample)) return { code: "bm-Nkoo", name: "NKo", confidence: 0.98 };
  if (/[\uABC0-\uABFF]/.test(sample)) return { code: "mni-Mtei", name: "Meiteilon (Manipuri)", confidence: 0.98 };

  // Devanagari script disambiguation (Marathi vs Nepali vs Hindi)
  if (/[\u0900-\u097F]/.test(sample)) {
    if (/ळ|(?:^|[\s,।?!.])(?:आहे|आहेत|आहात|नाही|माझं|तुम्ही|मला|कसं|कसे|काय|करा|मी)(?=$|[\s,।?!.])/.test(sample)) {
      return { code: "mr", name: "Marathi", confidence: 0.9 };
    }
    if (/(?:^|[\s,।?!.])(?:छ|छन्|गर्नुहोस्|तपाईं|कस्तो)(?=$|[\s,।?!.])/.test(sample)) {
      return { code: "ne", name: "Nepali", confidence: 0.88 };
    }
    return { code: "hi", name: "Hindi", confidence: 0.92 };
  }

  // Arabic script disambiguation (Persian vs Urdu vs Pashto vs Arabic)
  if (/[\u0600-\u06FF]/.test(sample)) {
    if (/[ٹڈڑںےھ]/.test(sample)) return { code: "ur", name: "Urdu", confidence: 0.94 };
    if (/[ټډړږښګڼ]/.test(sample)) return { code: "ps", name: "Pashto", confidence: 0.94 };
    if (/[پچژگ]/.test(sample) && !/[ٹڈڑ]/.test(sample)) return { code: "fa", name: "Persian", confidence: 0.9 };
    return { code: "ar", name: "Arabic", confidence: 0.92 };
  }

  // Cyrillic disambiguation
  if (/[\u0400-\u04FF]/.test(sample)) {
    if (/[іїєґ]/i.test(sample)) return { code: "uk", name: "Ukrainian", confidence: 0.95 };
    if (/[ў]/i.test(sample)) return { code: "be", name: "Belarusian", confidence: 0.94 };
    if (/[әғқңөұүһ]/i.test(sample)) return { code: "kk", name: "Kazakh", confidence: 0.94 };
    if (/[јљњћђ]/i.test(sample)) return { code: "sr", name: "Serbian", confidence: 0.93 };
    if (/(?:^|[\s,?!.])(?:здравей|благодаря|как|това|съм|да|не)(?=$|[\s,?!.])/i.test(sample)) {
      return { code: "bg", name: "Bulgarian", confidence: 0.86 };
    }
    return { code: "ru", name: "Russian", confidence: 0.9 };
  }

  // Distinctive Latin diacritics & lexical scoring
  const lower = sample.toLowerCase();
  if (/[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỷỹỵ]/i.test(sample)) {
    return { code: "vi", name: "Vietnamese", confidence: 0.95 };
  }
  if (/[ğışçöü]/i.test(sample) && /\b(?:merhaba|teşekkür|nasılsın|ve|bir|bu|evet|hayır|için)\b/i.test(lower)) {
    return { code: "tr", name: "Turkish", confidence: 0.92 };
  }
  if (/[ąćęłńśźż]/i.test(sample)) return { code: "pl", name: "Polish", confidence: 0.92 };
  if (/[čřšťůžě]/i.test(sample)) return { code: "cs", name: "Czech", confidence: 0.88 };
  if (/[őű]/i.test(sample) || /\b(?:köszönöm|szia|igen|nem|hogy)\b/i.test(lower)) {
    return { code: "hu", name: "Hungarian", confidence: 0.88 };
  }
  if (/[șț]/i.test(sample)) return { code: "ro", name: "Romanian", confidence: 0.9 };

  const latinProfiles: Array<{ code: string; name: string; cues: RegExp }> = [
    { code: "es", name: "Spanish", cues: /\b(?:hola|gracias|buenos|días|cómo|estás|por|favor|dónde|qué|para|con|una|los|las|sí)\b|[¿¡ñáéíóú]/gi },
    { code: "fr", name: "French", cues: /\b(?:bonjour|merci|comment|vous|être|avec|pour|dans|les|des|une|oui|non|est-ce|au revoir|s'il)\b|[àâæçéèêëîïôœùûü]/gi },
    { code: "de", name: "German", cues: /\b(?:hallo|danke|guten|morgen|wie|geht|bitte|ich|bin|und|der|die|das|nicht|für|ist)\b|[äöüß]/gi },
    { code: "it", name: "Italian", cues: /\b(?:ciao|grazie|buongiorno|come|stai|dove|per|favore|sono|una|che|non|molto|bene)\b|[àèéìòù]/gi },
    { code: "pt", name: "Portuguese (Brazil)", cues: /\b(?:olá|obrigado|obrigada|bom|dia|tudo|bem|você|como|está|por|para|não|sim|muito)\b|[ãõçáéíóú]/gi },
    { code: "nl", name: "Dutch", cues: /\b(?:hallo|dank|goedemorgen|hoe|gaat|het|met|jou|een|van|voor|niet|alsjeblieft)\b/gi },
    { code: "id", name: "Indonesian", cues: /\b(?:halo|terima|kasih|selamat|pagi|apa|kabar|saya|anda|tidak|ya|dengan|untuk)\b/gi },
    { code: "sw", name: "Swahili", cues: /\b(?:habari|asante|jambo|nzuri|karibu|tafadhali|ndiyo|hapana|nina|wewe|sana)\b/gi },
    { code: "en", name: "English", cues: /\b(?:the|and|is|are|you|hello|hi|thank|thanks|please|good|morning|how|where|what|when|with|this|that|for|have|would)\b/gi },
  ];

  let best: { code: string; name: string; score: number } | null = null;
  for (const profile of latinProfiles) {
    const matches = sample.match(profile.cues);
    const score = matches ? matches.length : 0;
    if (score > 0 && (!best || score > best.score)) {
      best = { code: profile.code, name: profile.name, score };
    }
  }
  if (best) {
    return {
      code: best.code,
      name: best.name,
      confidence: Math.min(0.95, 0.55 + best.score * 0.1),
    };
  }

  return { code: "en", name: "English", confidence: 0.45 };
}
