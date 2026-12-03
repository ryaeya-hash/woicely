import { strict as assert } from "node:assert";
import { unlink } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import { build } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  hasUserTapped,
  markUserTapped,
  resetAutoplayGateForTest,
} from "../src/voice/autoplayGate.ts";
import { BrowserVoiceService } from "../src/voice/BrowserVoiceService.ts";
import {
  getVoiceServiceForAgent,
  registerAgentVoiceService,
  unregisterAgentVoiceService,
} from "../src/voice/index.ts";
import { pickAgentGreeting } from "../src/lib/agentGreetings.ts";
import {
  NOTEBLOOM_GREETING_COUNT,
  pickNoteBloomWelcomeGreeting,
} from "../src/lib/notebloomGreetings.ts";
import { getDefaultAgentId, setDefaultAgentId } from "../src/lib/defaultAgent.ts";
import {
  generateCustomStyleFromVoice,
  getNotepadPaperStyle,
  isDarkHexColor,
} from "../src/lib/notepadThemes.ts";
import {
  extractShortChecklistItems,
  parseTodoVoiceCommand,
} from "../src/lib/todoVoiceParser.ts";
import {
  cleanNoteDictation,
  parseNoteBloomVoiceCommand,
} from "../src/lib/notebloomVoiceParser.ts";
import { parseGlobalVoiceCommand } from "../src/lib/voiceCommandRouter.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SRC_ROOT = path.resolve(__dirname, "../src");

interface BundleExports {
  LockedAgentScreen: React.ComponentType<{
    agent: {
      id: string;
      name: string;
      tagline: string;
      accent: string;
      gradient: string[];
      orb: string;
      languages: string[];
      audienceTag?: string | null;
      greeting: string;
      suggestions: string[];
      voice?: {
        rate?: number;
        pitch?: number;
        preferredVoice?: string | null;
        micVariant?: string | null;
      } | null;
    };
    userName?: string | null;
  }>;
  registerAgentMic: (
    agentId: string,
    component: React.ComponentType<Record<string, unknown>>,
  ) => void;
  unregisterAgentMic: (agentId: string) => void;
}

async function loadLockedAgentScreenForTest(): Promise<BundleExports> {
  const outfile = path.join(
    __dirname,
    `.tmp-locked-agent-screen-${process.pid}.mjs`,
  );

  const stubPlugin = {
    name: "test-agent-kit-stubs",
    setup(pluginBuild: {
      onResolve: (
        filter: { filter: RegExp },
        cb: (args: { path: string }) => { path: string; namespace: string } | undefined,
      ) => void;
      onLoad: (
        filter: { filter: RegExp; namespace: string },
        cb: () => { contents: string; loader: "ts" },
      ) => void;
    }) {
      pluginBuild.onResolve({ filter: /hooks\/useAgentChat$/ }, () => ({
        path: "useAgentChat-stub",
        namespace: "stub",
      }));
      pluginBuild.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
        loader: "ts",
        contents: `
          export function useAgentChat() {
            return {
              conversations: [],
              historyLoading: false,
              activeConversationId: null,
              messages: [],
              pendingActions: [],
              resolvingActionId: null,
              actionErrors: {},
              loadingMessages: false,
              isStreaming: false,
              waitingFirstToken: false,
              statusMessage: null,
              streamingBubbleId: null,
              errorMessage: null,
              failedPrompt: null,
              selectConversation: async () => true,
              startNewChat: () => {},
              removeConversation: async () => {},
              sendMessage: async () => {},
              stopStreaming: () => {},
              confirmPendingAction: async () => {},
              cancelPendingAction: async () => {},
            };
          }
        `,
      }));
    },
  };

  try {
    await build({
      entryPoints: [path.join(SRC_ROOT, "agent-kit/index.ts")],
      bundle: true,
      format: "esm",
      platform: "node",
      jsx: "automatic",
      outfile,
      define: {
        "import.meta.env.VITE_API_URL": '"http://localhost:8000"',
        "import.meta.env.DEV": "false",
      },
      external: ["react", "react-dom", "react/jsx-runtime"],
      plugins: [stubPlugin],
      logLevel: "silent",
    });

    return (await import(
      `${pathToFileURL(outfile).href}?t=${Date.now()}`
    )) as BundleExports;
  } finally {
    await unlink(outfile).catch(() => { });
  }
}

function extractTagSkeleton(html: string): string {
  // Keep structural tags and kit identifiers while stripping text and colour/agent attributes.
  const withoutDataAgent = html
    .replace(/data-agent-id="[^"]*"/g, 'data-agent-id="*"')
    .replace(/style="[^"]*"/g, 'style="*"')
    .replace(/placeholder="[^"]*"/g, 'placeholder="*"')
    .replace(/<textarea[^>]*>[\s\S]*?<\/textarea>/g, "<textarea>");

  const tags = withoutDataAgent.match(/<\/?[a-zA-Z0-9-]+(?:\s+data-kit="[^"]*")?[^>]*>/g) ?? [];
  return tags
    .map((tag) => {
      const kitMatch = tag.match(/data-kit="([^"]+)"/);
      const nameMatch = tag.match(/^<\/?([a-zA-Z0-9-]+)/);
      const prefix = tag.startsWith("</") ? "/" : "";
      const tagName = nameMatch ? nameMatch[1] : tag;
      return kitMatch ? `<${prefix}${tagName}[data-kit=${kitMatch[1]}]>` : `<${prefix}${tagName}>`;
    })
    .join("");
}

describe("Locked agent screen & voice autoplay gate", () => {
  afterEach(() => {
    resetAutoplayGateForTest();
  });

  it("renders identical DOM structure for differently coloured assistants", async () => {
    const prevWindow = (globalThis as Record<string, unknown>).window;
    (globalThis as Record<string, unknown>).window = {
      SpeechRecognition: class { },
      location: { protocol: "https:", hostname: "localhost" },
      addEventListener: () => { },
    };

    try {
      const { LockedAgentScreen } = await loadLockedAgentScreenForTest();

      const amberHtml = renderToStaticMarkup(
        React.createElement(LockedAgentScreen, {
          userName: "Alreya Fernandes",
          agent: {
            id: "notes",
            name: "Voice Notes",
            tagline: "Speak freely and capture notes",
            accent: "#b45309",
            gradient: ["#b45309", "#d97706"],
            orb: "radial-gradient(circle, #fde68a, #b45309)",
            languages: ["en"],
            greeting: "I'm Voice Notes. Tell me what you want to jot down.",
            suggestions: ["Take a quick note", "Summarize my day", "List action items"],
          },
        }),
      );

      const tealHtml = renderToStaticMarkup(
        React.createElement(LockedAgentScreen, {
          userName: "Alreya Fernandes",
          agent: {
            id: "coach",
            name: "Coach Teal",
            tagline: "Daily clarity coach",
            accent: "#0f766e",
            gradient: ["#0f766e", "#14b8a6"],
            orb: "radial-gradient(circle, #99f6e4, #0f766e)",
            languages: ["en"],
            greeting: "I'm Coach Teal. What goal are we tackling?",
            suggestions: ["Practice intro", "Set 3 goals", "Review habits"],
          },
        }),
      );

      // Core locked markers and controls must be present on both
      for (const html of [amberHtml, tealHtml]) {
        assert.match(html, /data-kit="locked-agent-screen"/);
        assert.match(html, /data-kit="orb"/);
        assert.match(html, /data-kit="voice-mic"/);
        assert.match(html, /data-kit="voice-composer"/);
        assert.match(html, /Hi Alreya,/);
        assert.match(html, /Hear it/);
        assert.match(html, /h-16 w-16[^>]*sm:h-\[72px\] sm:w-\[72px\]/);
      }
      assert.match(amberHtml, /Voice Notes/);
      assert.match(tealHtml, /Coach Teal/);

      // Theme colours and agent copy differ
      assert.match(amberHtml, /#b45309/);
      assert.match(amberHtml, /Voice Notes/);
      assert.match(tealHtml, /#0f766e/);
      assert.match(tealHtml, /Coach Teal/);

      // Identical HTML tag hierarchy & kit order
      assert.equal(
        extractTagSkeleton(amberHtml),
        extractTagSkeleton(tealHtml),
        "Specialized assistants must render identical DOM skeleton from the locked kit.",
      );
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWindow;
      }
    }
  });

  it("falls back greeting cleanly when user name is missing", async () => {
    const { LockedAgentScreen } = await loadLockedAgentScreenForTest();

    const html = renderToStaticMarkup(
      React.createElement(LockedAgentScreen, {
        userName: null,
        agent: {
          id: "translator",
          name: "Bhasha Buddy",
          tagline: "Live bilingual interpreter",
          accent: "#e11d48",
          gradient: ["#e11d48", "#fb7185"],
          orb: "radial-gradient(circle, #fda4af, #e11d48)",
          languages: ["en", "hi"],
          greeting: "I'm Bhasha Buddy. Which language should we translate?",
          suggestions: ["Translate to Hindi", "Speak in Marathi", "Keep it natural"],
        },
      }),
    );

    assert.match(html, /Hi there, I&#x27;m Fluencia\. What do you want to translate today\?/);
    assert.match(html, /I&#x27;m Bhasha Buddy\. Which language should we translate\?/);
    assert.match(html, /Hear it/);
  });

  it("varies greetings per agent and parses global voice navigation, Ticksy checklists, & translation commands", () => {
    const fluenciaGreetings = [0, 1, 2, 3].map((seed) =>
      pickAgentGreeting("translator", "Alreya", "Fluencia", "en", seed),
    );
    assert.equal(new Set(fluenciaGreetings).size, 4);
    assert.match(fluenciaGreetings[0], /Alreya/);
    assert.match(fluenciaGreetings[0], /Fluencia/i);

    const ticksyGreetings = [0, 1, 2, 3].map((seed) =>
      pickAgentGreeting("todo", "Alreya", "Ticksy", "en", seed),
    );
    assert.equal(new Set(ticksyGreetings).size, 4);
    assert.match(ticksyGreetings[0], /Ticksy/i);

    const notebloomGreetings = [0, 1, 2, 3].map((seed) =>
      pickAgentGreeting("notebloom", "Alreya", "NoteBloom", "en", seed),
    );
    assert.equal(new Set(notebloomGreetings).size, 4);
    assert.match(notebloomGreetings[0], /NoteBloom/i);

    const echoGreeting = pickAgentGreeting("echo", "Alreya", "Echo", "en", 0);
    assert.match(echoGreeting, /how can i help you today/i);

    const switchCmd = parseGlobalVoiceCommand(
      "Hello Echo, I wanted to translate how are you to Kannada",
      "home",
    );
    assert.deepEqual(switchCmd, {
      type: "open_agent",
      agentId: "translator",
      sourceLang: undefined,
      targetLang: "kn",
      customTargetName: undefined,
      forwardText: "how are you",
      spokenConfirmation: "Opening Fluencia to translate into Kannada.",
    });

    const ticksyRoute = parseGlobalVoiceCommand(
      "Woicly, I need to see my todo list today",
      "home",
    );
    assert.deepEqual(ticksyRoute, {
      type: "open_agent",
      agentId: "todo",
      forwardText: undefined,
      spokenConfirmation: "Opening Ticksy.",
    });

    const ticksyAddRoute = parseGlobalVoiceCommand(
      "Add buy milk today to my to-do list",
      "home",
    );
    assert.deepEqual(ticksyAddRoute, {
      type: "open_agent",
      agentId: "todo",
      forwardText: "buy milk today",
      spokenConfirmation: "Opening Ticksy.",
    });

    const today = new Date();
    const todayDate = [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, "0"),
      String(today.getDate()).padStart(2, "0"),
    ].join("-");

    assert.deepEqual(extractShortChecklistItems("I need to buy milk today"), [
      {
        title: "Buy milk",
        dueToday: true,
        dueDate: todayDate,
        dueTime: null,
        recurrence: null,
        category: "Shopping",
        priority: 2,
      },
    ]);
    assert.deepEqual(
      extractShortChecklistItems("Umm, I was telling you that I wanted to buy milk."),
      [
        {
          title: "Buy milk",
          dueToday: false,
          dueDate: null,
          dueTime: null,
          recurrence: null,
          category: "Shopping",
          priority: 2,
        },
      ],
    );
    
        const checklistSummary = (text: string) =>
      extractShortChecklistItems(text).map(({ title, dueToday }) => ({
        title,
        dueToday,
      }));

    assert.deepEqual(
      checklistSummary("I think, um, we should probably schedule a meeting for Monday."),
      [{ title: "Schedule a meeting for Monday", dueToday: false }],
    );

    assert.deepEqual(
      checklistSummary("I need to, you know, write down that the customer hasn't paid yet."),
      [{ title: "Customer payment pending", dueToday: false }],
    );

    assert.deepEqual(
      checklistSummary("umm, I was saying, that, I need to, buy milk today"),
      [{ title: "Buy milk", dueToday: true }],
    );

    assert.deepEqual(
      checklistSummary("remind me to call mom and pay electricity bill"),
      [
        { title: "Remind me to call mom", dueToday: false },
        { title: "Pay electricity bill", dueToday: false },
      ],
    );
    assert.deepEqual(parseTodoVoiceCommand("check off buy milk"), {
      type: "complete",
      query: "buy milk",
    });
    assert.deepEqual(parseTodoVoiceCommand("edit buy milk to buy 2 liters of milk"), {
      type: "edit",
      targetQuery: "buy milk",
      newTitle: "Buy 2 liters of milk",
    });
    assert.deepEqual(parseTodoVoiceCommand("Ticksy, take me to Woicly"), {
      type: "route",
      action: {
        type: "open_home",
        spokenConfirmation: "Opening Woicly Home.",
      },
    });
    assert.deepEqual(parseTodoVoiceCommand("can you move to Woicely"), {
      type: "route",
      action: {
        type: "open_home",
        spokenConfirmation: "Opening Woicly Home.",
      },
    });
    assert.deepEqual(parseTodoVoiceCommand("move me to Fluencia"), {
      type: "route",
      action: {
        type: "open_agent",
        agentId: "translator",
        targetLang: undefined,
        customTargetName: undefined,
        forwardText: undefined,
        spokenConfirmation: "Opening Fluencia.",
      },
    });
    assert.deepEqual(parseTodoVoiceCommand("thank you"), {
      type: "chat",
      reply: "You're welcome! Let me know what's next.",
    });
    assert.deepEqual(parseTodoVoiceCommand("generate rainbow pattern"), {
      type: "notepad_style",
      prompt: "generate rainbow pattern",
    });

    const rainbowStyle = generateCustomStyleFromVoice("generate rainbow pattern");
    assert.ok(rainbowStyle?.notepad?.customPatternSvgDataUrl);
    assert.match(rainbowStyle.notepad.customPatternLabel ?? "", /rainbow/i);

    const teddyStyle = generateCustomStyleFromVoice("can you form a teddy bear pattern on the notepad");
    assert.ok(teddyStyle?.notepad?.customPatternSvgDataUrl);
    assert.match(teddyStyle.notepad.customPatternLabel ?? "", /teddy bear/i);

    const pinkBananaStyle = generateCustomStyleFromVoice("can you form pink bananas");
    assert.ok(pinkBananaStyle?.notepad?.customPatternSvgDataUrl);
    assert.match(pinkBananaStyle.notepad.customPatternLabel ?? "", /pink bananas/i);

    const universalStyle = generateCustomStyleFromVoice("generate diamond pattern");
    assert.ok(universalStyle?.notepad?.customPatternSvgDataUrl);
    assert.match(universalStyle.notepad.customPatternLabel ?? "", /diamond/i);

    const bananaPaper = getNotepadPaperStyle({
      category: "pattern",
      color: "#FFFDF3",
      pattern: "bananas",
    });
    assert.equal(bananaPaper.darkSheet, false);
    assert.match(bananaPaper.backgroundImage, /data:image\/svg\+xml/);

    const darkPaper = getNotepadPaperStyle({
      category: "dark",
      color: "#111827",
      pattern: "ruled",
    });
    assert.equal(darkPaper.darkSheet, true);
    assert.equal(isDarkHexColor("#111827"), true);
    assert.equal(isDarkHexColor("#FDF3D7"), false);

    const fluenciaHomeCmd = parseGlobalVoiceCommand(
      "Fluencia take me to Woicely",
      "translator",
    );
    assert.deepEqual(fluenciaHomeCmd, {
      type: "open_home",
      spokenConfirmation: "Opening Woicly Home.",
    });

    const themeCmd = parseGlobalVoiceCommand("Switch to day mode", "home");
    assert.deepEqual(themeCmd, {
      type: "set_theme",
      mode: "light",
      spokenConfirmation: "Switched to day mode.",
    });

    // NoteBloom full voice-control commands
    assert.deepEqual(parseNoteBloomVoiceCommand("create notebook Biology"), {
      type: "create_notebook",
      name: "Biology",
    });
    assert.deepEqual(parseNoteBloomVoiceCommand("add a new page"), {
      type: "new_page",
    });
    assert.deepEqual(parseNoteBloomVoiceCommand("go to page 3"), {
      type: "goto_page",
      target: 3,
    });
    assert.deepEqual(parseNoteBloomVoiceCommand("set title to Cell Respiration"), {
      type: "set_title",
      title: "Cell Respiration",
    });
    assert.deepEqual(parseNoteBloomVoiceCommand("switch page theme to lavender"), {
      type: "set_page_theme",
      theme: "lavender",
    });
    assert.deepEqual(parseNoteBloomVoiceCommand("use cursive handwriting"), {
      type: "set_handwriting",
      handwriting: "cursive",
    });
    assert.deepEqual(parseNoteBloomVoiceCommand("add diagram for water cycle"), {
      type: "add_diagram",
      topic: "water cycle",
    });
    assert.deepEqual(parseNoteBloomVoiceCommand("send this note to Maya"), {
      type: "send",
      target: "Maya",
    });
    assert.deepEqual(
      parseNoteBloomVoiceCommand("confirm", { awaitingSendConfirm: true }),
      { type: "confirm_send" },
    );
    assert.deepEqual(parseNoteBloomVoiceCommand("take me to Woicly"), {
      type: "route",
      action: {
        type: "open_home",
        spokenConfirmation: "Opening Woicly Home.",
      },
    });
    assert.equal(
      cleanNoteDictation("umm i was telling you that mitochondria make ATP"),
      "Mitochondria make ATP",
    );
    assert.deepEqual(parseNoteBloomVoiceCommand("open book"), {
      type: "open_book",
    });
    assert.deepEqual(parseNoteBloomVoiceCommand("close book"), {
      type: "close_book",
    });
    assert.deepEqual(parseNoteBloomVoiceCommand("flip back to front cover"), {
      type: "front_cover",
    });
    assert.deepEqual(parseNoteBloomVoiceCommand("rename book to Chemistry"), {
      type: "rename_notebook",
      name: "Chemistry",
    });
    assert.deepEqual(parseNoteBloomVoiceCommand("change pen colour to purple"), {
      type: "set_pen_color",
      color: "#7c3aed",
      label: "Purple",
    });
    assert.deepEqual(parseNoteBloomVoiceCommand("demo write"), {
      type: "demo_write",
    });
    assert.deepEqual(parseNoteBloomVoiceCommand("hello comma how are you question mark"), {
      type: "dictate",
      text: "Hello, how are you?",
    });
    assert.deepEqual(parseNoteBloomVoiceCommand("exclamation"), {
      type: "dictate",
      text: "!",
    });
    assert.deepEqual(parseNoteBloomVoiceCommand("delete last word"), {
      type: "delete_edit",
      target: "word",
    });
    assert.deepEqual(parseNoteBloomVoiceCommand("clear page"), {
      type: "delete_edit",
      target: "all",
    });
    assert.deepEqual(parseNoteBloomVoiceCommand("create folder Chemistry"), {
      type: "create_notebook",
      name: "Chemistry",
    });

    assert.equal(NOTEBLOOM_GREETING_COUNT, 100);
    const seenGreetings = new Set<string>();
    for (let i = 0; i < 100; i += 1) {
      const picked = pickNoteBloomWelcomeGreeting("Alreya", i);
      assert.match(picked.text, /Alreya/);
      seenGreetings.add(picked.text);
    }
    assert.equal(seenGreetings.size, 100);
  });

  it("blocks spoken autoplay until user taps in the app", () => {
    resetAutoplayGateForTest();
    assert.equal(hasUserTapped(), false);
    markUserTapped();
    assert.equal(hasUserTapped(), true);
  });

  it("allows per-agent custom mic UI, animated micVariant, and custom VoiceService", async () => {
    const prevWindow = (globalThis as Record<string, unknown>).window;
    (globalThis as Record<string, unknown>).window = {
      SpeechRecognition: class { },
      location: { protocol: "https:", hostname: "localhost" },
      addEventListener: () => { },
    };

    const { LockedAgentScreen, registerAgentMic, unregisterAgentMic } =
      await loadLockedAgentScreenForTest();

    const CustomChefMic = (props: Record<string, unknown>) =>
      React.createElement(
        "button",
        {
          type: "button",
          "data-kit": "custom-chef-mic",
          "data-state": String(props.state ?? "idle"),
        },
        "Custom Chef Mic",
      );

    registerAgentMic("custom_chef", CustomChefMic);

    const customServiceStub = new BrowserVoiceService({
      createRecognition: null,
      speechSynthesis: null,
    });
    registerAgentVoiceService("custom_chef", () => customServiceStub);

    try {
      const customHtml = renderToStaticMarkup(
        React.createElement(LockedAgentScreen, {
          userName: "Alreya",
          agent: {
            id: "custom_chef",
            name: "Chef Bot",
            tagline: "Kitchen helper",
            accent: "#b45309",
            gradient: ["#b45309", "#d97706"],
            orb: "radial-gradient(circle, #fde68a, #b45309)",
            languages: ["en"],
            greeting: "I'm Chef Bot.",
            suggestions: ["Quick pasta", "Soup idea", "Timer tips"],
            voice: { rate: 1.05, pitch: 1.2, preferredVoice: "Aria", micVariant: "custom" },
          },
        }),
      );

      assert.match(customHtml, /data-kit="custom-chef-mic"/);
      assert.match(customHtml, /Custom Chef Mic/);

      const waveformHtml = renderToStaticMarkup(
        React.createElement(LockedAgentScreen, {
          userName: "Alreya",
          agent: {
            id: "wave_agent",
            name: "Wave Guide",
            tagline: "Waveform mic test",
            accent: "#0f766e",
            gradient: ["#0f766e", "#14b8a6"],
            orb: "radial-gradient(circle, #99f6e4, #0f766e)",
            languages: ["en"],
            greeting: "I'm Wave Guide.",
            suggestions: ["One", "Two", "Three"],
            voice: { micVariant: "waveform" },
          },
        }),
      );
      assert.match(waveformHtml, /data-kit="voice-mic"[^>]*data-variant="waveform"/);

      assert.equal(getVoiceServiceForAgent("custom_chef"), customServiceStub);
      assert.notEqual(getVoiceServiceForAgent("wave_agent"), customServiceStub);

      const spokenUtterances: Array<{ voice: { name: string } | null; pitch?: number; rate: number }> = [];
      const customSynth = new BrowserVoiceService({
        speechSynthesis: {
          getVoices: () => [
            { name: "Microsoft Heera", lang: "en-IN", default: true },
            { name: "Microsoft Aria Online (Natural)", lang: "en-IN" },
          ],
          speak: (u) => {
            spokenUtterances.push({
              voice: u.voice as { name: string } | null,
              pitch: u.pitch,
              rate: u.rate,
            });
            u.onstart?.();
            u.onend?.();
          },
          cancel: () => { },
        },
      });
      customSynth.speak("Hello!", "en", undefined, {
        rate: 1.05,
        pitch: 1.25,
        preferredVoice: "Heera",
      });
      assert.equal(spokenUtterances.length, 1);
      assert.equal(spokenUtterances[0]?.voice?.name, "Microsoft Heera");
      assert.equal(spokenUtterances[0]?.pitch, 1.25);
      assert.equal(spokenUtterances[0]?.rate, 1.05);

      // Test default startup agent storage
      const storage = new Map<string, string>();
      ((globalThis as Record<string, unknown>).window as Record<string, unknown>).localStorage = {
        getItem: (k: string) => storage.get(k) ?? null,
        setItem: (k: string, v: string) => {
          storage.set(k, v);
        },
        removeItem: (k: string) => {
          storage.delete(k);
        },
      };
      assert.equal(getDefaultAgentId(), null);
      setDefaultAgentId("translator");
      assert.equal(getDefaultAgentId(), "translator");
      setDefaultAgentId(null);
      assert.equal(getDefaultAgentId(), null);

      const fluenciaHtml = renderToStaticMarkup(
        React.createElement(LockedAgentScreen, {
          userName: "Alreya",
          agent: {
            id: "translator",
            name: "Fluencia",
            tagline: "Translate voice & text naturally across Kannada, English, Hindi, Marathi, and any language",
            accent: "#be185d",
            gradient: ["#ff4d6d", "#8b5cf6"],
            orb: "linear-gradient(180deg, #ff4d6d 0%, #da48ad 52%, #8b5cf6 100%)",
            languages: ["en", "kn", "hi", "mr"],
            greeting: "I'm Fluencia, your voice translator.",
            suggestions: [
              "Translate Kannada to English, Hindi, or Marathi",
              "Translate 'How are you doing today?' into Kannada",
              "Translate Hindi to Marathi",
            ],
            voice: { rate: 1.08, pitch: 1.02, micVariant: "waveform" },
          },
        }),
      );
      assert.match(fluenciaHtml, /Fluencia/);
      assert.match(fluenciaHtml, /data-kit="fluencia-translator-bar"/);
      assert.match(fluenciaHtml, /Kannada/);
      assert.match(fluenciaHtml, /Visible Spoken Text/);
      assert.doesNotMatch(fluenciaHtml, /Quick try:/);
      assert.doesNotMatch(fluenciaHtml, /Live speech text appears here as you speak/);
    } finally {
      unregisterAgentMic("custom_chef");
      unregisterAgentVoiceService("custom_chef");
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWindow;
      }
    }
  });
});
