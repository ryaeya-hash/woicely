import assert from "node:assert/strict";
import test from "node:test";
import {
  BrowserVoiceService,
  mapRecognitionError,
  rankVoiceQuality,
  type SpeechRecognitionLike,
  type SpeechSynthesisLike,
  type TimerAdapter,
  type UtteranceLike,
} from "../src/voice/BrowserVoiceService.ts";
import {
  getDefaultVoiceLang,
  resolveVoiceLocale,
} from "../src/voice/languages.ts";
import {
  cleanTextForSpeech,
  splitIntoSentenceChunks,
} from "../src/voice/textCleanup.ts";
import {
  containsKannada,
  parseTranslatorOutput,
  translateOffline,
  translateWithoutGeminiApi,
  transliterateDevanagari,
  transliterateKannada,
} from "../src/voice/kannadaSpeech.ts";

class FakeSpeechRecognition implements SpeechRecognitionLike {
  lang = "";
  continuous = false;
  interimResults = false;
  startedCount = 0;
  stoppedCount = 0;
  abortedCount = 0;

  onresult: SpeechRecognitionLike["onresult"] = null;
  onerror: SpeechRecognitionLike["onerror"] = null;
  onend: SpeechRecognitionLike["onend"] = null;

  start(): void {
    this.startedCount += 1;
  }

  stop(): void {
    this.stoppedCount += 1;
  }

  abort(): void {
    this.abortedCount += 1;
  }

  emitTranscript(segments: Array<{ text: string; isFinal: boolean }>): void {
    this.onresult?.({
      resultIndex: 0,
      results: segments.map((seg) => ({
        isFinal: seg.isFinal,
        length: 1,
        0: { transcript: seg.text },
      })),
    });
  }

  emitError(error: string): void {
    this.onerror?.({ error });
  }
}

class FakeSpeechSynthesis implements SpeechSynthesisLike {
  speaking = false;
  pending = false;
  voices: Array<{ name: string; lang: string }> = [
    { name: "Google IN English", lang: "en-IN" },
    { name: "Google Hindi", lang: "hi-IN" },
  ];
  spokenUtterances: UtteranceLike[] = [];
  cancelCount = 0;

  getVoices() {
    return this.voices;
  }

  speak(utterance: UtteranceLike): void {
    this.speaking = true;
    this.spokenUtterances.push(utterance);
    utterance.onstart?.();
  }

  cancel(): void {
    this.cancelCount += 1;
    this.speaking = false;
  }

  finishCurrent(): void {
    const current = this.spokenUtterances[this.spokenUtterances.length - 1];
    this.speaking = false;
    current?.onend?.();
  }
}

function createFakeTimers() {
  let nextId = 1;
  const tasks = new Map<number, { fn: () => void; ms: number }>();

  const timers: TimerAdapter = {
    setTimeout(fn: () => void, ms: number) {
      const id = nextId++;
      tasks.set(id, { fn, ms });
      return id as unknown as ReturnType<typeof globalThis.setTimeout>;
    },
    clearTimeout(id: ReturnType<typeof globalThis.setTimeout>) {
      tasks.delete(id as unknown as number);
    },
  };

  return {
    timers,
    activeCount: () => tasks.size,
    flushNext: () => {
      const first = tasks.entries().next();
      if (first.done) {
        return false;
      }
      const [id, task] = first.value;
      tasks.delete(id);
      task.fn();
      return true;
    },
  };
}

test("textCleanup strips markdown, links, code blocks, and emojis before TTS", () => {
  const dirty = [
    "# Heading Note 🎉",
    "",
    "Check **important** _items_ and `save_note` inline code.",
    "Use [Open Voice Notes](/app/agents/notes) or visit https://example.com/docs.",
    "",
    "```python",
    "print('secret code')",
    "```",
    "- First item ✅",
    "- Second item.",
  ].join("\n");

  const cleaned = cleanTextForSpeech(dirty);
  assert.equal(cleaned.includes("#"), false);
  assert.equal(cleaned.includes("**"), false);
  assert.equal(cleaned.includes("```"), false);
  assert.equal(cleaned.includes("print('secret code')"), false);
  assert.equal(cleaned.includes("/app/agents/notes"), false);
  assert.equal(cleaned.includes("https://"), false);
  assert.equal(cleaned.includes("🎉"), false);
  assert.equal(cleaned.includes("✅"), false);
  assert.equal(cleaned.includes("Open Voice Notes"), true);
  assert.equal(cleaned.includes("important items"), true);

  const chunks = splitIntoSentenceChunks(cleaned);
  assert.ok(chunks.length >= 2);
});

test("language mapping covers en, hinglish, hi, mr, kn and manifest defaults", () => {
  assert.equal(resolveVoiceLocale("en"), "en-IN");
  assert.equal(resolveVoiceLocale("hinglish"), "en-IN");
  assert.equal(resolveVoiceLocale("hi"), "hi-IN");
  assert.equal(resolveVoiceLocale("mr"), "mr-IN");
  assert.equal(resolveVoiceLocale("kn"), "kn-IN");
  assert.equal(getDefaultVoiceLang(["kn", "en"]), "kn");
  assert.equal(getDefaultVoiceLang(["hi", "en"]), "hi");
  assert.equal(getDefaultVoiceLang(["mr"]), "mr");
  assert.equal(getDefaultVoiceLang(undefined), "en");
});

test("BrowserVoiceService handles unsupported browser cleanly", () => {
  const synth = new FakeSpeechSynthesis();
  const service = new BrowserVoiceService({
    createRecognition: null,
    speechSynthesis: synth,
  });

  assert.equal(service.isSupported(), false);

  const errors: string[] = [];
  let ended = false;
  const started = service.startListening("en", {
    onInterim: () => {},
    onFinal: () => {},
    onError: (err) => errors.push(`${err.code}:${err.message}`),
    onEnd: () => {
      ended = true;
    },
  });

  assert.equal(started, false);
  assert.equal(ended, true);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^unsupported:.*Chrome or Edge/);
});

test("BrowserVoiceService delivers interim text and auto-sends final text after 1.5s silence", () => {
  let activeRec: FakeSpeechRecognition | null = null;
  const fakeTimers = createFakeTimers();
  const synth = new FakeSpeechSynthesis();

  const service = new BrowserVoiceService({
    createRecognition: () => {
      activeRec = new FakeSpeechRecognition();
      return activeRec;
    },
    speechSynthesis: synth,
    timers: fakeTimers.timers,
    silenceTimeoutMs: 1500,
  });

  assert.equal(service.isSupported(), true);

  const interims: string[] = [];
  const finals: string[] = [];
  let endedCount = 0;

  const started = service.startListening("hinglish", {
    onInterim: (t) => interims.push(t),
    onFinal: (t) => finals.push(t),
    onError: (err) => assert.fail(`Unexpected error: ${err.message}`),
    onEnd: () => {
      endedCount += 1;
    },
  });

  assert.equal(started, true);
  assert.ok(activeRec);
  assert.equal(activeRec.lang, "en-IN");
  assert.equal(activeRec.startedCount, 1);

  // Starting a second recording while already active is ignored.
  const secondAttempt = service.startListening("hi", {
    onInterim: () => {},
    onFinal: () => {},
    onError: () => {},
    onEnd: () => {},
  });
  assert.equal(secondAttempt, false);

  activeRec.emitTranscript([{ text: "save note", isFinal: false }]);
  assert.deepEqual(interims, ["save note"]);
  assert.equal(fakeTimers.activeCount(), 1);
  assert.deepEqual(finals, []);

  activeRec.emitTranscript([{ text: "save note buy milk", isFinal: true }]);
  assert.deepEqual(interims, ["save note", "save note buy milk"]);
  assert.equal(fakeTimers.activeCount(), 1);

  // Simulate 1.5 seconds of silence elapsing -> auto-finalizes cleanly.
  assert.equal(fakeTimers.flushNext(), true);
  assert.deepEqual(finals, ["save note buy milk"]);
  assert.equal(activeRec.stoppedCount, 1);
  assert.equal(endedCount, 1);
});

test("BrowserVoiceService manual stopListening cancels silence timer without sending", () => {
  let activeRec: FakeSpeechRecognition | null = null;
  const fakeTimers = createFakeTimers();
  const service = new BrowserVoiceService({
    createRecognition: () => {
      activeRec = new FakeSpeechRecognition();
      return activeRec;
    },
    speechSynthesis: new FakeSpeechSynthesis(),
    timers: fakeTimers.timers,
  });

  const finals: string[] = [];
  let ended = 0;
  service.startListening("hi", {
    onInterim: () => {},
    onFinal: (t) => finals.push(t),
    onError: (err) => assert.fail(`Unexpected error: ${err.message}`),
    onEnd: () => {
      ended += 1;
    },
  });

  assert.equal(activeRec!.lang, "hi-IN");
  activeRec!.emitTranscript([{ text: "namaste", isFinal: false }]);
  assert.equal(fakeTimers.activeCount(), 1);

  service.stopListening();
  assert.equal(fakeTimers.activeCount(), 0);
  assert.equal(activeRec!.stoppedCount, 1);
  assert.deepEqual(finals, []);
  assert.equal(ended, 1);
});

test("BrowserVoiceService interrupts active speech when user taps mic, and refuses mic feedback during TTS", () => {
  let rec: FakeSpeechRecognition | null = null;
  const synth = new FakeSpeechSynthesis();
  const fakeTimers = createFakeTimers();
  const service = new BrowserVoiceService({
    createRecognition: () => {
      rec = new FakeSpeechRecognition();
      return rec;
    },
    speechSynthesis: synth,
    timers: fakeTimers.timers,
  });

  let ttsStarted = false;
  let ttsEnded = false;
  service.speak(
    "Here is the first detailed sentence so it plays cleanly on its own. **Second** [link](https://x.com) sentence!",
    "en",
    {
      onStart: () => {
        ttsStarted = true;
      },
      onEnd: () => {
        ttsEnded = true;
      },
    },
  );

  assert.equal(ttsStarted, true);
  assert.equal(ttsEnded, false);
  assert.equal(synth.spokenUtterances.length, 1);
  assert.equal(
    synth.spokenUtterances[0].text,
    "Here is the first detailed sentence so it plays cleanly on its own.",
  );

  // Completing first sentence queues second cleaned chunk immediately.
  synth.finishCurrent();
  assert.equal(synth.spokenUtterances.length, 2);
  assert.equal(synth.spokenUtterances[1].text, "Second link sentence!");

  // Direct startListening while assistant is speaking is blocked so it never hears itself.
  const blockedWhileSpeaking = service.startListening("en", {
    onInterim: () => {},
    onFinal: () => {},
    onError: () => {},
    onEnd: () => {},
  });
  assert.equal(blockedWhileSpeaking, false);
  assert.equal(rec, null);

  // Explicit interruption stops TTS first, then allows listening immediately.
  service.stopSpeaking();
  assert.equal(synth.cancelCount, 1);
  assert.equal(ttsEnded, true);

  const started = service.startListening("en", {
    onInterim: () => {},
    onFinal: () => {},
    onError: () => {},
    onEnd: () => {},
  });
  assert.equal(started, true);
  assert.equal(rec!.startedCount, 1);

  // Starting TTS stops active listening so it never hears itself.
  service.speak("Assistant response.", "en");
  assert.equal(rec!.stoppedCount, 1);
});

test("rankVoiceQuality prefers Neural/Google/Online voices over legacy Windows SAPI voices", () => {
  const synth = new FakeSpeechSynthesis();
  synth.voices = [
    { name: "Microsoft Ravi - English (India)", lang: "en-IN", localService: true },
    { name: "Microsoft David - English (United States)", lang: "en-US", localService: true },
    { name: "Microsoft Neerja Online (Natural) - English (India)", lang: "en-IN", localService: false },
    { name: "Google UK English Female", lang: "en-GB", localService: false },
  ] as unknown as typeof synth.voices;

  const service = new BrowserVoiceService({
    createRecognition: null,
    speechSynthesis: synth,
  });

  const ranked = service.getVoices("en");
  assert.equal(
    ranked[0].name,
    "Microsoft Neerja Online (Natural) - English (India)",
  );
  assert.ok(
    rankVoiceQuality(ranked[0], "en-IN") >
      rankVoiceQuality({ name: "Microsoft Ravi - English (India)", lang: "en-IN" }, "en-IN"),
  );
  assert.ok(
    rankVoiceQuality(
      { name: "Microsoft Sapna Online (Natural) - Kannada (India)", lang: "kn-IN", localService: false },
      "kn-IN",
    ) > 150,
  );
});

test("BrowserVoiceService reports missing voice for Marathi without throwing and maps permission denied", () => {
  let rec: FakeSpeechRecognition | null = null;
  const synth = new FakeSpeechSynthesis(); // Only has en-IN and hi-IN
  const service = new BrowserVoiceService({
    createRecognition: () => {
      rec = new FakeSpeechRecognition();
      return rec;
    },
    speechSynthesis: synth,
    timers: createFakeTimers().timers,
  });

  let noVoiceLocale = "";
  let speakEnded = false;
  service.speak("नमस्कार", "mr", {
    onNoVoice: (loc) => {
      noVoiceLocale = loc;
    },
    onEnd: () => {
      speakEnded = true;
    },
  });
  assert.equal(noVoiceLocale, "mr-IN");
  assert.equal(speakEnded, true);
  assert.equal(synth.spokenUtterances.length, 0);

  const receivedErrors: Array<{ code: string; message: string; fix?: string }> = [];
  let listenEnded = false;
  service.startListening("mr", {
    onInterim: () => {},
    onFinal: () => {},
    onError: (err) => receivedErrors.push(err),
    onEnd: () => {
      listenEnded = true;
    },
  });
  assert.equal(rec!.lang, "mr-IN");

  rec!.emitError("not-allowed");
  assert.equal(listenEnded, true);
  assert.equal(receivedErrors.length, 1);
  assert.equal(receivedErrors[0].code, "not-allowed");
  assert.match(receivedErrors[0].fix ?? "", /address bar/i);
});

test("Voice diagnostics map all 7 recognition errors, block insecure origins, and log lifecycle events", () => {
  const errorCodes = [
    "not-allowed",
    "service-not-allowed",
    "audio-capture",
    "no-speech",
    "network",
    "language-not-supported",
    "aborted",
  ] as const;

  for (const code of errorCodes) {
    const mapped = mapRecognitionError(code);
    assert.equal(mapped.code, code);
    assert.ok(mapped.message.includes(code));
    assert.ok(mapped.fix && mapped.fix.length > 10);
  }

  // Insecure non-localhost HTTP origin is rejected before starting mic.
  const insecureErrors: Array<{ code: string; message: string; fix?: string }> = [];
  const insecureService = new BrowserVoiceService({
    createRecognition: () => new FakeSpeechRecognition(),
    speechSynthesis: new FakeSpeechSynthesis(),
    isSecureContext: () => false,
  });
  const okInsecure = insecureService.startListening("en", {
    onInterim: () => {},
    onFinal: () => {},
    onError: (err) => insecureErrors.push(err),
    onEnd: () => {},
  });
  assert.equal(okInsecure, false);
  assert.equal(insecureErrors[0].code, "insecure-context");
  assert.match(insecureErrors[0].fix ?? "", /localhost|https/i);

  // Lifecycle debug events (onstart, onaudiostart, onspeechstart, onresult, onend) are emitted.
  const events: string[] = [];
  let activeRec: FakeSpeechRecognition | null = null;
  const diagService = new BrowserVoiceService({
    createRecognition: () => {
      activeRec = new FakeSpeechRecognition();
      return activeRec;
    },
    speechSynthesis: new FakeSpeechSynthesis(),
    timers: createFakeTimers().timers,
    isSecureContext: () => true,
    isDev: false,
    onDebug: (entry) => events.push(entry.event),
  });

  diagService.startListening("hi", {
    onInterim: () => {},
    onFinal: () => {},
    onError: () => {},
    onEnd: () => {},
    onAudioReady: () => events.push("audio-ready-callback"),
  });
  assert.equal(activeRec!.continuous, false);
  activeRec!.onstart?.();
  activeRec!.onaudiostart?.();
  activeRec!.onspeechstart?.();
  activeRec!.emitTranscript([{ text: "hello", isFinal: true }]);
  activeRec!.onend?.();

  for (const expected of [
    "onstart",
    "onaudiostart",
    "audio-ready-callback",
    "onspeechstart",
    "onresult",
    "onend",
  ]) {
    assert.equal(events.includes(expected), true, `Missing event ${expected}`);
  }
});

test("BrowserVoiceService defaults to faster 1.16x rate and reports interrupted vs natural onEnd", () => {
  const synth = new FakeSpeechSynthesis();
  const service = new BrowserVoiceService({
    createRecognition: () => new FakeSpeechRecognition(),
    speechSynthesis: synth,
    timers: createFakeTimers().timers,
  });

  const endFlags: Array<boolean | undefined> = [];
  service.speak("Hello there.", "en", {
    onEnd: (interrupted) => endFlags.push(interrupted),
  });
  assert.equal(synth.spokenUtterances[0].rate, 1.16);
  synth.finishCurrent();
  assert.deepEqual(endFlags, [false]);

  service.speak(
    "This second reply will be interrupted early.",
    "en",
    {
      onEnd: (interrupted) => endFlags.push(interrupted),
    },
    { rate: 1.3 },
  );
  assert.equal(synth.spokenUtterances[1].rate, 1.3);
  service.stopSpeaking();
  assert.deepEqual(endFlags, [false, true]);
});

test("BrowserVoiceService streams incremental sentences without cancelling active audio and finalizes immediately on natural end", () => {
  let activeRec: FakeSpeechRecognition | null = null;
  const synth = new FakeSpeechSynthesis();
  const fakeTimers = createFakeTimers();
  const service = new BrowserVoiceService({
    createRecognition: () => {
      activeRec = new FakeSpeechRecognition();
      return activeRec;
    },
    speechSynthesis: synth,
    timers: fakeTimers.timers,
    silenceTimeoutMs: 1050,
    finalSettleMs: 350,
  });

  // 1. Streaming sentence chunks with append:true do not cancel already-playing speech.
  let speakStarted = false;
  let speakEnded = false;
  const cbs = {
    onStart: () => {
      speakStarted = true;
    },
    onEnd: () => {
      speakEnded = true;
    },
  };
  service.speak("Here is the first sentence.", "en", cbs, { append: false });
  service.speak("Here is the second sentence right after.", "en", cbs, {
    append: true,
  });

  assert.equal(speakStarted, true);
  assert.equal(speakEnded, false);
  assert.equal(synth.cancelCount, 0);
  assert.equal(synth.spokenUtterances.length, 1);

  synth.finishCurrent();
  assert.equal(synth.spokenUtterances.length, 2);
  assert.equal(
    synth.spokenUtterances[1].text,
    "Here is the second sentence right after.",
  );
  synth.finishCurrent();
  assert.equal(speakEnded, true);

  // 2. When browser VAD fires onend naturally with captured text, send immediately.
  const finals: string[] = [];
  let listenEnded = 0;
  service.startListening("en", {
    onInterim: () => {},
    onFinal: (t) => finals.push(t),
    onError: () => {},
    onEnd: () => {
      listenEnded += 1;
    },
  });
  activeRec!.emitTranscript([{ text: "how do I delete a screenshot", isFinal: true }]);
  activeRec!.onend?.();
  assert.deepEqual(finals, ["how do I delete a screenshot"]);
  assert.equal(listenEnded, 1);
});

test("Kannada offline phrasebook translates cleanly without API and BrowserVoiceService speaks Kannada phonetically without kn-IN voice", async () => {
  assert.equal(containsKannada("ನಮಸ್ಕಾರ"), true);
  assert.equal(containsKannada("Hello"), false);

  const phonetic = transliterateKannada("ನಮಸ್ಕಾರ");
  assert.equal(phonetic, "namaskaara");
  assert.equal(transliterateDevanagari("नमस्ते"), "namaste");

  const offline = translateOffline("Hello, how are you?", "en", "kn");
  assert.ok(offline);
  assert.equal(offline.translated, "ನಮಸ್ಕಾರ, ನೀವು ಹೇಗಿದ್ದೀರಿ?");
  assert.equal(offline.pronunciation, "namaskaara, neevu hegiddiri?");
  assert.equal(
    offline.formattedReply,
    "ನಮಸ್ಕಾರ, ನೀವು ಹೇಗಿದ್ದೀರಿ?\nPronunciation: namaskaara, neevu hegiddiri?",
  );

  const zeroApiResult = await translateWithoutGeminiApi("Hi, how are you?", "en", "kn");
  assert.equal(zeroApiResult.translated, "ನಮಸ್ಕಾರ, ನೀವು ಹೇಗಿದ್ದೀರಿ?");
  assert.equal(zeroApiResult.pronunciation, "namaskaara, neevu hegiddiri?");

  const strippedLegacy = parseTranslatorOutput(
    "In Kannada, you can say: ನಮಸ್ಕಾರ, ನೀವು ಹೇಗಿದ್ದೀರಿ? You can pronounce it as Namaskara, neevu hegiddira. Would you like to translate anything else?",
  );
  assert.equal(strippedLegacy.translation, "ನಮಸ್ಕಾರ, ನೀವು ಹೇಗಿದ್ದೀರಿ?");
  assert.equal(strippedLegacy.pronunciation, "Namaskara, neevu hegiddira");

  const parsed = parseTranslatorOutput(
    "You can say: ಧನ್ಯವಾದಗಳು\nPronunciation: dhanyavaadagalu",
  );
  assert.equal(parsed.translation, "ಧನ್ಯವಾದಗಳು");
  assert.equal(parsed.pronunciation, "dhanyavaadagalu");

  // FakeSpeechSynthesis only has en-IN and hi-IN (no kn-IN voice installed).
  // BrowserVoiceService must transliterate Kannada and speak via en-IN instead of staying silent.
  const synth = new FakeSpeechSynthesis();
  const service = new BrowserVoiceService({
    createRecognition: null,
    speechSynthesis: synth,
  });

  let noVoiceFired = false;
  service.speak("ನಮಸ್ಕಾರ", "kn", {
    onNoVoice: () => {
      noVoiceFired = true;
    },
  });
  assert.equal(noVoiceFired, false);
  assert.equal(synth.spokenUtterances.length, 1);
  assert.equal(synth.spokenUtterances[0].text, "namaskaara");
  assert.equal(synth.spokenUtterances[0].lang, "en-IN");
});
