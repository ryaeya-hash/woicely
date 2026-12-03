import assert from "node:assert/strict";
import test from "node:test";
import {
  ALL_FLUENCIA_LANGUAGES,
  AUTO_DETECT_CODE,
  detectLanguageFromText,
  findFluenciaLanguage,
  searchFluenciaLanguages,
} from "../src/lib/fluenciaLanguages.ts";
import { translateWithOfflinePackages } from "../src/lib/fluenciaOffline.ts";
import {
  applyGlossaryTerms,
  applyStyleAndToneLocally,
  buildExpertSegments,
  computeTrackChangesDiff,
  findTranslationMemoryMatch,
  localAlternativeSuggestions,
  localDeepLWritePolish,
  localRephraseVariants,
  localShortenText,
} from "../src/lib/fluenciaTools.ts";

test("Fluencia language catalog includes all 249 languages without UI icon tokens", () => {
  assert.equal(ALL_FLUENCIA_LANGUAGES.length, 249);
  assert.equal(ALL_FLUENCIA_LANGUAGES[0].name, "Abkhaz");
  assert.equal(ALL_FLUENCIA_LANGUAGES[ALL_FLUENCIA_LANGUAGES.length - 1].name, "Zulu");
  assert.equal(findFluenciaLanguage("auto_awesome"), undefined);
  assert.equal(findFluenciaLanguage("history"), undefined);
  assert.ok(findFluenciaLanguage("Meiteilon (Manipuri)"));
  assert.ok(findFluenciaLanguage("Santali (Ol Chiki)"));
  assert.ok(searchFluenciaLanguages("Crimean").length === 2);
});

test("detectLanguageFromText identifies scripts and Latin languages inside Select language", () => {
  assert.equal(detectLanguageFromText("ನಮಸ್ಕಾರ, ನೀವು ಹೇಗಿದ್ದೀರಿ?")?.code, "kn");
  assert.equal(detectLanguageFromText("नमस्ते, आप कैसे हैं?")?.code, "hi");
  assert.equal(detectLanguageFromText("मी ठीक आहे, धन्यवाद.")?.code, "mr");
  assert.equal(detectLanguageFromText("Hola, ¿cómo estás hoy?")?.code, "es");
  assert.equal(detectLanguageFromText("Bonjour, comment allez-vous aujourd'hui ?")?.code, "fr");
  assert.equal(detectLanguageFromText("こんにちは、お元気ですか？")?.code, "ja");
  assert.equal(detectLanguageFromText("안녕하세요")?.code, "ko");
  assert.equal(detectLanguageFromText("مرحبا كيف حالك")?.code, "ar");
});

test("Offline downloaded packages translate cleanly when Wi-Fi is off", () => {
  const esRes = translateWithOfflinePackages("Thank you very much", AUTO_DETECT_CODE, "es", ["en", "kn", "hi", "mr", "es"]);
  assert.equal(esRes?.translated, "Muchas gracias");
  assert.equal(esRes?.engine, "offline_pack");

  const reverseFr = translateWithOfflinePackages("Bonjour !", AUTO_DETECT_CODE, "en", ["en", "fr"]);
  assert.equal(reverseFr?.detectedSourceCode, "fr");
  assert.equal(reverseFr?.translated, "Good morning!");
});

test("All 6 Editing tools and Customization helpers work deterministically", () => {
  const polished = localDeepLWritePolish("teh report is definately seperated. i cant attend");
  assert.equal(polished, "The report is definitely separated. I can't attend.");

  const rephrases = localRephraseVariants("Please check teh update.");
  assert.ok(rephrases.length >= 2);

  const shortened = localShortenText("Actually, in order to basically check this update at this point in time.");
  assert.ok(shortened.length < "Actually, in order to basically check this update at this point in time.".length);

  const alts = localAlternativeSuggestions("Hello, how are you?");
  assert.ok(alts.length >= 1);

  const diff = computeTrackChangesDiff("Hello world", "Hello Fluencia world");
  assert.ok(diff.some((d) => d.kind === "add" && d.text === "Fluencia"));

  const segs = buildExpertSegments("One. Two.", "Uno. Dos.");
  assert.equal(segs.length, 2);

  const glossaryApplied = applyGlossaryTerms("Open Woicely now", "Open Woicely now", [
    { id: "1", sourceTerm: "Woicely", targetTerm: "वॉइसली", enabled: true },
  ]);
  assert.equal(glossaryApplied, "Open वॉइसली now");

  const formal = applyStyleAndToneLocally("Thanks, I can't wait.", {
    formality: "formal",
    writingStyle: "business",
    tone: "confident",
  });
  assert.ok(formal.includes("cannot") && formal.includes("Thank you"));

  const tm = findTranslationMemoryMatch("Good morning", "en", "es", [
    { id: "tm1", sourceText: "Good morning", targetText: "Buenos días", sourceLang: "en", targetLang: "es", approvedAt: "2026-12-03" },
  ]);
  assert.equal(tm?.targetText, "Buenos días");
});
