import {
  AUTO_DETECT_CODE,
  detectLanguageFromText,
  findFluenciaLanguage,
} from "./fluenciaLanguages.ts";
import {
  containsDevanagari,
  containsKannada,
  stripTranslationCommandWrappers,
  translateOffline,
  transliterateDevanagari,
  transliterateKannada,
} from "../voice/kannadaSpeech.ts";
import type { VoiceLangCode } from "../voice/languages.ts";

function buildOfflinePronunciation(text: string): string | null {
  if (containsKannada(text)) return transliterateKannada(text) || null;
  if (containsDevanagari(text)) return transliterateDevanagari(text) || null;
  return null;
}

export interface OfflinePackDefinition {
  code: string;
  name: string;
  sizeLabel: string;
  builtIn?: boolean;
  phrases: Record<string, string>;
}

const DOWNLOADED_PACKS_KEY = "woicely.fluencia.offline_packs.v1";
const CACHED_PAIR_DICT_KEY = "woicely.fluencia.offline_cache.v1";
const SIMULATE_OFFLINE_KEY = "woicely.fluencia.simulate_offline.v1";

/**
 * Starter offline bilingual dictionaries installed on demand (or built-in) so translation
 * continues smoothly even when Wi-Fi is disconnected.
 */
export const OFFLINE_PACKAGE_CATALOG: readonly OfflinePackDefinition[] = [
  {
    code: "en",
    name: "English (Core)",
    sizeLabel: "Built-in · 1.2 MB",
    builtIn: true,
    phrases: {},
  },
  {
    code: "kn",
    name: "Kannada",
    sizeLabel: "Built-in · 1.8 MB",
    builtIn: true,
    phrases: {},
  },
  {
    code: "hi",
    name: "Hindi",
    sizeLabel: "Built-in · 1.9 MB",
    builtIn: true,
    phrases: {},
  },
  {
    code: "mr",
    name: "Marathi",
    sizeLabel: "Built-in · 1.7 MB",
    builtIn: true,
    phrases: {},
  },
  {
    code: "es",
    name: "Spanish",
    sizeLabel: "2.4 MB",
    phrases: {
      "hello": "Hola",
      "hello, how are you?": "Hola, ¿cómo estás?",
      "how are you?": "¿Cómo estás?",
      "good morning": "Buenos días",
      "good morning!": "¡Buenos días!",
      "good evening": "Buenas tardes",
      "thank you": "Gracias",
      "thank you very much": "Muchas gracias",
      "please": "Por favor",
      "where is the station?": "¿Dónde está la estación?",
      "i need help": "Necesito ayuda",
      "yes": "Sí",
      "no": "No",
      "goodbye": "Adiós",
    },
  },
  {
    code: "fr",
    name: "French",
    sizeLabel: "2.3 MB",
    phrases: {
      "hello": "Bonjour",
      "hello, how are you?": "Bonjour, comment allez-vous ?",
      "how are you?": "Comment allez-vous ?",
      "good morning": "Bonjour",
      "good morning!": "Bonjour !",
      "good evening": "Bonsoir",
      "thank you": "Merci",
      "thank you very much": "Merci beaucoup",
      "please": "S'il vous plaît",
      "where is the station?": "Où est la gare ?",
      "i need help": "J'ai besoin d'aide",
      "yes": "Oui",
      "no": "Non",
      "goodbye": "Au revoir",
    },
  },
  {
    code: "de",
    name: "German",
    sizeLabel: "2.5 MB",
    phrases: {
      "hello": "Hallo",
      "hello, how are you?": "Hallo, wie geht es Ihnen?",
      "how are you?": "Wie geht es Ihnen?",
      "good morning": "Guten Morgen",
      "good morning!": "Guten Morgen!",
      "good evening": "Guten Abend",
      "thank you": "Danke",
      "thank you very much": "Vielen Dank",
      "please": "Bitte",
      "where is the station?": "Wo ist der Bahnhof?",
      "i need help": "Ich brauche Hilfe",
      "yes": "Ja",
      "no": "Nein",
      "goodbye": "Auf Wiedersehen",
    },
  },
  {
    code: "it",
    name: "Italian",
    sizeLabel: "2.1 MB",
    phrases: {
      "hello": "Ciao",
      "hello, how are you?": "Ciao, come stai?",
      "how are you?": "Come stai?",
      "good morning": "Buongiorno",
      "good morning!": "Buongiorno!",
      "thank you": "Grazie",
      "thank you very much": "Grazie mille",
      "please": "Per favore",
      "where is the station?": "Dov'è la stazione?",
      "i need help": "Ho bisogno di aiuto",
      "yes": "Sì",
      "no": "No",
      "goodbye": "Arrivederci",
    },
  },
  {
    code: "pt",
    name: "Portuguese (Brazil)",
    sizeLabel: "2.2 MB",
    phrases: {
      "hello": "Olá",
      "hello, how are you?": "Olá, como você está?",
      "good morning": "Bom dia",
      "good morning!": "Bom dia!",
      "thank you": "Obrigado",
      "thank you very much": "Muito obrigado",
      "please": "Por favor",
      "where is the station?": "Onde fica a estação?",
      "i need help": "Eu preciso de ajuda",
      "yes": "Sim",
      "no": "Não",
    },
  },
  {
    code: "ja",
    name: "Japanese",
    sizeLabel: "3.1 MB",
    phrases: {
      "hello": "こんにちは",
      "hello, how are you?": "こんにちは、お元気ですか？",
      "good morning": "おはようございます",
      "good morning!": "おはようございます！",
      "thank you": "ありがとうございます",
      "thank you very much": "本当にありがとうございます",
      "please": "お願いします",
      "where is the station?": "駅はどこですか？",
      "i need help": "助けが必要です",
      "yes": "はい",
      "no": "いいえ",
    },
  },
  {
    code: "ko",
    name: "Korean",
    sizeLabel: "2.8 MB",
    phrases: {
      "hello": "안녕하세요",
      "hello, how are you?": "안녕하세요, 잘 지내세요?",
      "good morning": "좋은 아침입니다",
      "good morning!": "좋은 아침입니다!",
      "thank you": "감사합니다",
      "thank you very much": "정말 감사합니다",
      "please": "부탁합니다",
      "where is the station?": "역이 어디에 있나요?",
      "i need help": "도움이 필요합니다",
      "yes": "네",
      "no": "아니요",
    },
  },
  {
    code: "zh-CN",
    name: "Chinese (Simplified)",
    sizeLabel: "3.3 MB",
    phrases: {
      "hello": "你好",
      "hello, how are you?": "你好，你好吗？",
      "good morning": "早上好",
      "good morning!": "早上好！",
      "thank you": "谢谢",
      "thank you very much": "非常感谢",
      "please": "请",
      "where is the station?": "车站在哪里？",
      "i need help": "我需要帮助",
      "yes": "是",
      "no": "不是",
    },
  },
  {
    code: "ar",
    name: "Arabic",
    sizeLabel: "2.7 MB",
    phrases: {
      "hello": "مرحبا",
      "hello, how are you?": "مرحبا، كيف حالك؟",
      "good morning": "صباح الخير",
      "good morning!": "صباح الخير!",
      "thank you": "شكرا",
      "thank you very much": "شكرا جزيلا",
      "please": "من فضلك",
      "where is the station?": "أين المحطة؟",
      "i need help": "أحتاج إلى مساعدة",
      "yes": "نعم",
      "no": "لا",
    },
  },
  {
    code: "ru",
    name: "Russian",
    sizeLabel: "2.6 MB",
    phrases: {
      "hello": "Привет",
      "hello, how are you?": "Привет, как дела?",
      "good morning": "Доброе утро",
      "good morning!": "Доброе утро!",
      "thank you": "Спасибо",
      "thank you very much": "Большое спасибо",
      "please": "Пожалуйста",
      "where is the station?": "Где находится станция?",
      "i need help": "Мне нужна помощь",
      "yes": "Да",
      "no": "Нет",
    },
  },
  {
    code: "ta",
    name: "Tamil",
    sizeLabel: "2.2 MB",
    phrases: {
      "hello": "வணக்கம்",
      "hello, how are you?": "வணக்கம், எப்படி இருக்கிறீர்கள்?",
      "good morning": "காலை வணக்கம்",
      "good morning!": "காலை வணக்கம்!",
      "thank you": "நன்றி",
      "thank you very much": "மிக்க நன்றி",
      "please": "தயவுசெய்து",
      "where is the station?": "நிலையம் எங்கே உள்ளது?",
      "i need help": "எனக்கு உதவி தேவை",
      "yes": "ஆம்",
      "no": "இல்லை",
    },
  },
  {
    code: "te",
    name: "Telugu",
    sizeLabel: "2.2 MB",
    phrases: {
      "hello": "నమస్కారం",
      "hello, how are you?": "నమస్కారం, మీరు ఎలా ఉన్నారు?",
      "good morning": "శుభోదయం",
      "good morning!": "శుభోదయం!",
      "thank you": "ధన్యవాదాలు",
      "thank you very much": "చాలా ధన్యవాదాలు",
      "please": "దయచేసి",
      "where is the station?": "స్టేషన్ ఎక్కడ ఉంది?",
      "i need help": "నాకు సహాయం కావాలి",
      "yes": "అవును",
      "no": "కాదు",
    },
  },
  {
    code: "bn",
    name: "Bengali",
    sizeLabel: "2.3 MB",
    phrases: {
      "hello": "নমস্কার",
      "hello, how are you?": "হ্যালো, কেমন আছেন?",
      "good morning": "সুপ্রভাত",
      "good morning!": "সুপ্রভাত!",
      "thank you": "ধন্যবাদ",
      "thank you very much": "অনেক ধন্যবাদ",
      "please": "দয়া করে",
      "where is the station?": "স্টেশনটি কোথায়?",
      "i need help": "আমার সাহায্য প্রয়োজন",
    },
  },
  {
    code: "ml",
    name: "Malayalam",
    sizeLabel: "2.2 MB",
    phrases: {
      "hello": "നമസ്കാരം",
      "hello, how are you?": "നമസ്കാരം, സുഖമാണോ?",
      "good morning": "സുപ്രഭാതം",
      "thank you": "നന്ദി",
      "thank you very much": "വളരെ നന്ദി",
      "where is the station?": "സ്റ്റേഷൻ എവിടെയാണ്?",
      "i need help": "എനിക്ക് സഹായം വേണം",
    },
  },
  {
    code: "gu",
    name: "Gujarati",
    sizeLabel: "2.1 MB",
    phrases: {
      "hello": "નમસ્તે",
      "hello, how are you?": "નમસ્તે, કેમ છો?",
      "good morning": "સુપ્રભાત",
      "thank you": "આભાર",
      "thank you very much": "ખૂબ ખૂબ આભાર",
      "where is the station?": "સ્ટેશન ક્યાં છે?",
    },
  },
  {
    code: "pa",
    name: "Punjabi (Gurmukhi)",
    sizeLabel: "2.1 MB",
    phrases: {
      "hello": "ਸਤ ਸ੍ਰੀ ਅਕਾਲ",
      "hello, how are you?": "ਸਤ ਸ੍ਰੀ ਅਕਾਲ, ਤੁਸੀਂ ਕਿਵੇਂ ਹੋ?",
      "thank you": "ਧੰਨਵਾਦ",
      "thank you very much": "ਬਹੁਤ ਬਹੁਤ ਧੰਨਵਾਦ",
      "where is the station?": "ਸਟੇਸ਼ਨ ਕਿੱਥੇ ਹੈ?",
    },
  },
  {
    code: "ur",
    name: "Urdu",
    sizeLabel: "2.2 MB",
    phrases: {
      "hello": "السلام علیکم",
      "hello, how are you?": "السلام علیکم، آپ کیسے ہیں؟",
      "good morning": "صبح بخیر",
      "thank you": "شکریہ",
      "thank you very much": "بہت بہت شکریہ",
      "where is the station?": "اسٹیشن کہاں ہے؟",
    },
  },
];

const BUILTIN_PACK_CODES = OFFLINE_PACKAGE_CATALOG.filter((p) => p.builtIn).map((p) => p.code);

export function loadDownloadedPackageCodes(): string[] {
  try {
    const raw = window.localStorage.getItem(DOWNLOADED_PACKS_KEY);
    if (!raw) return [...BUILTIN_PACK_CODES];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...BUILTIN_PACK_CODES];
    return [...new Set([...BUILTIN_PACK_CODES, ...parsed.filter((c): c is string => typeof c === "string")])];
  } catch {
    return [...BUILTIN_PACK_CODES];
  }
}

export function saveDownloadedPackageCodes(codes: string[]): string[] {
  const merged = [...new Set([...BUILTIN_PACK_CODES, ...codes])];
  try {
    window.localStorage.setItem(DOWNLOADED_PACKS_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage limits.
  }
  return merged;
}

export function loadSimulatedOffline(): boolean {
  try {
    return window.localStorage.getItem(SIMULATE_OFFLINE_KEY) === "true";
  } catch {
    return false;
  }
}

export function saveSimulatedOffline(offline: boolean): void {
  try {
    window.localStorage.setItem(SIMULATE_OFFLINE_KEY, offline ? "true" : "false");
  } catch {
    // Ignore storage limits.
  }
}

interface CachedTranslationRecord {
  targetText: string;
  pronunciation: string | null;
}

function loadCachedTranslations(): Record<string, CachedTranslationRecord> {
  try {
    const raw = window.localStorage.getItem(CACHED_PAIR_DICT_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, CachedTranslationRecord>) : {};
  } catch {
    return {};
  }
}

export function cacheOfflineTranslation(
  sourceText: string,
  sourceCode: string,
  targetCode: string,
  targetText: string,
  pronunciation: string | null,
): void {
  const key = `${sourceCode}|${targetCode}|${sourceText.trim().toLowerCase()}`;
  const reverseKey = `${targetCode}|${sourceCode}|${targetText.trim().toLowerCase()}`;
  try {
    const cache = loadCachedTranslations();
    cache[key] = { targetText, pronunciation };
    cache[reverseKey] = { targetText: sourceText.trim(), pronunciation: null };
    const entries = Object.entries(cache);
    const trimmed = entries.length > 400 ? Object.fromEntries(entries.slice(entries.length - 400)) : cache;
    window.localStorage.setItem(CACHED_PAIR_DICT_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore quota limits.
  }
}

export interface UniversalTranslationResult {
  translated: string;
  pronunciation: string | null;
  detectedSourceCode: string | null;
  detectedSourceName: string | null;
  engine: "offline_pack" | "cache" | "online" | "word_fallback";
}

function isCoreVoiceLang(code: string): code is VoiceLangCode {
  return code === "en" || code === "kn" || code === "hi" || code === "mr";
}

/**
 * Lookup offline pack dictionaries + local phrasebook + cached prior translations.
 */
export function translateWithOfflinePackages(
  rawText: string,
  sourceCode: string,
  targetCode: string,
  downloadedCodes: string[],
): UniversalTranslationResult | null {
  const clean = stripTranslationCommandWrappers(rawText) || rawText.trim();
  if (!clean) return null;

  const detected =
    sourceCode === AUTO_DETECT_CODE ? detectLanguageFromText(clean) : null;
  const resolvedSource = detected?.code ?? (sourceCode === AUTO_DETECT_CODE ? "en" : sourceCode);

  if (resolvedSource === targetCode) {
    return {
      translated: clean,
      pronunciation: null,
      detectedSourceCode: detected?.code ?? null,
      detectedSourceName: detected?.name ?? null,
      engine: "offline_pack",
    };
  }

  // 1. Check user's cached translations (available offline anytime a pack is downloaded)
  const cache = loadCachedTranslations();
  const cachedExact =
    cache[`${resolvedSource}|${targetCode}|${clean.toLowerCase()}`] ??
    cache[`${AUTO_DETECT_CODE}|${targetCode}|${clean.toLowerCase()}`];
  if (cachedExact) {
    return {
      translated: cachedExact.targetText,
      pronunciation: cachedExact.pronunciation,
      detectedSourceCode: detected?.code ?? null,
      detectedSourceName: detected?.name ?? null,
      engine: "cache",
    };
  }

  // 2. Check core 4-language built-in phrasebook
  if (isCoreVoiceLang(resolvedSource) && isCoreVoiceLang(targetCode)) {
    const core = translateOffline(clean, resolvedSource, targetCode);
    if (core) {
      return {
        translated: core.translated,
        pronunciation: core.pronunciation ?? null,
        detectedSourceCode: detected?.code ?? null,
        detectedSourceName: detected?.name ?? null,
        engine: "offline_pack",
      };
    }
  }

  // 3. Check downloaded language pack phrases (English <-> Downloaded Pack or cross-pack via English)
  const lower = clean.toLowerCase();
  const targetPack = OFFLINE_PACKAGE_CATALOG.find((p) => p.code === targetCode);
  const sourcePack = OFFLINE_PACKAGE_CATALOG.find((p) => p.code === resolvedSource);

  if (targetPack && downloadedCodes.includes(targetPack.code)) {
    const exact = targetPack.phrases[lower];
    if (exact) {
      const pron = buildOfflinePronunciation(exact);
      return {
        translated: exact,
        pronunciation: pron,
        detectedSourceCode: detected?.code ?? null,
        detectedSourceName: detected?.name ?? null,
        engine: "offline_pack",
      };
    }
  }

  if (sourcePack && downloadedCodes.includes(sourcePack.code)) {
    const matchedEn = Object.entries(sourcePack.phrases).find(
      ([, translated]) => translated.toLowerCase() === lower,
    )?.[0];
    if (matchedEn) {
      if (targetCode === "en") {
        return {
          translated: matchedEn.charAt(0).toUpperCase() + matchedEn.slice(1),
          pronunciation: null,
          detectedSourceCode: detected?.code ?? null,
          detectedSourceName: detected?.name ?? null,
          engine: "offline_pack",
        };
      }
      if (targetPack && downloadedCodes.includes(targetPack.code) && targetPack.phrases[matchedEn]) {
        return {
          translated: targetPack.phrases[matchedEn],
          pronunciation: null,
          detectedSourceCode: detected?.code ?? null,
          detectedSourceName: detected?.name ?? null,
          engine: "offline_pack",
        };
      }
    }
  }

  return null;
}

/**
 * Full 249-language translator with automatic source language detection (`auto`)
 * and automatic Wi-Fi-off fallback onto downloaded packages & local cache.
 */
export async function translateUniversalText(
  rawText: string,
  sourceCode: string,
  targetCode: string,
  options: {
    downloadedCodes: string[];
    offlineOnly?: boolean;
  },
): Promise<UniversalTranslationResult> {
  const clean = stripTranslationCommandWrappers(rawText) || rawText.trim();
  const localDetected =
    sourceCode === AUTO_DETECT_CODE ? detectLanguageFromText(clean) : null;

  if (!clean) {
    return {
      translated: "",
      pronunciation: null,
      detectedSourceCode: localDetected?.code ?? null,
      detectedSourceName: localDetected?.name ?? null,
      engine: "offline_pack",
    };
  }

  // Always check instant offline packages & cached memory first when offlineOnly or exact offline hit
  const offlineHit = translateWithOfflinePackages(
    clean,
    sourceCode,
    targetCode,
    options.downloadedCodes,
  );
  if (offlineHit && (options.offlineOnly || offlineHit.engine !== "cache")) {
    return offlineHit;
  }

  if (options.offlineOnly || (typeof navigator !== "undefined" && navigator.onLine === false)) {
    if (offlineHit) return offlineHit;
    const packReady = options.downloadedCodes.includes(targetCode);
    const targetName = findFluenciaLanguage(targetCode)?.name ?? targetCode;
    return {
      translated: packReady
        ? `[Offline · ${targetName} pack] "${clean}" — not in local phrasebook yet. Download or translate once online to cache it.`
        : `[Wi-Fi Off] Download the "${targetName}" offline package in Download packages to translate offline.`,
      pronunciation: null,
      detectedSourceCode: localDetected?.code ?? null,
      detectedSourceName: localDetected?.name ?? null,
      engine: "word_fallback",
    };
  }

  const sl = sourceCode === AUTO_DETECT_CODE ? "auto" : sourceCode;
  const tl = targetCode === AUTO_DETECT_CODE ? "en" : targetCode;

  // Free unauthenticated Google Translate endpoint supporting all 249 codes + sl=auto language detection
  try {
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), 6000);
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(clean)}`;
    const res = await fetch(url, { signal: controller.signal });
    globalThis.clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as unknown[];
      if (Array.isArray(data) && Array.isArray(data[0])) {
        const translated = (data[0] as unknown[][])
          .map((seg) => (Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : ""))
          .join("")
          .trim();
        const remoteCode = typeof data[2] === "string" ? data[2] : null;
        const remoteLang = remoteCode ? findFluenciaLanguage(remoteCode) : undefined;
        const detectedSourceCode = remoteLang?.code ?? remoteCode ?? localDetected?.code ?? null;
        const detectedSourceName =
          remoteLang?.name ?? localDetected?.name ?? (remoteCode ? remoteCode.toUpperCase() : null);
        if (translated) {
          const pron = buildOfflinePronunciation(translated);
          cacheOfflineTranslation(
            clean,
            detectedSourceCode ?? sl,
            tl,
            translated,
            pron,
          );
          return {
            translated,
            pronunciation: pron,
            detectedSourceCode,
            detectedSourceName,
            engine: "online",
          };
        }
      }
    }
  } catch {
    // Fall through to MyMemory / offline fallback.
  }

  // Secondary public MyMemory fallback (requires concrete source code)
  try {
    const concreteSource = sl === "auto" ? (localDetected?.code ?? "en") : sl;
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), 5000);
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean)}&langpair=${encodeURIComponent(`${concreteSource}|${tl}`)}`;
    const res = await fetch(url, { signal: controller.signal });
    globalThis.clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as { responseData?: { translatedText?: string } };
      const translated = data.responseData?.translatedText?.trim();
      if (translated) {
        const pron = buildOfflinePronunciation(translated);
        cacheOfflineTranslation(clean, concreteSource, tl, translated, pron);
        return {
          translated,
          pronunciation: pron,
          detectedSourceCode: localDetected?.code ?? concreteSource,
          detectedSourceName: localDetected?.name ?? findFluenciaLanguage(concreteSource)?.name ?? null,
          engine: "online",
        };
      }
    }
  } catch {
    // Fall through to offline fallback.
  }

  if (offlineHit) return offlineHit;
  const targetName = findFluenciaLanguage(tl)?.name ?? tl;
  return {
    translated: `[Offline fallback · ${targetName}] ${clean}`,
    pronunciation: null,
    detectedSourceCode: localDetected?.code ?? null,
    detectedSourceName: localDetected?.name ?? null,
    engine: "word_fallback",
  };
}
