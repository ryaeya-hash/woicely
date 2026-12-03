import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Orb, type OrbState } from "../components/Orb";
import { ThemeToggle } from "../components/ThemeToggle";
import {
  SpiralRingsSvg,
  TicksyInlineMovingPen,
} from "../components/TicksyNotepadVisuals";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useTodoVoice } from "../hooks/useTodoVoice";
import {
  DARK_PRESETS,
  generateCustomStyleFromVoice,
  getNotepadPaperStyle,
  isDarkHexColor,
  PASTEL_PRESETS,
  PATTERN_PRESETS,
  PEN_INK_OPTIONS,
  type NotepadSelection,
  type SavedGeneratedPattern,
} from "../lib/notepadThemes";
import {
  completeTask,
  createTask,
  deleteTask,
  getLocalDate,
  getTasks,
  uncompleteTask,
  updateTask,
  type TodoTask,
} from "../lib/todo";
import {
  extractShortChecklistItems,
  type ExtractedChecklistItem,
} from "../lib/todoVoiceParser";
import type {
  PendingAgentHandoff,
  VoiceCommandAction,
} from "../lib/voiceCommandRouter";
import {
  playCheckmarkSound,
  playWritingScratchSound,
} from "../voice";
import "./TodoPage.css";

type View = "today" | "upcoming" | "completed" | "all";

const TICKSY_ORB_COLORS: [string, string] = ["#4F6BF7", "#00DFF0"];
const NOTEPAD_STORAGE_KEY = "woicely_ticksy_notepad";
const PEN_INK_STORAGE_KEY = "woicely_ticksy_ink";
const GENERATED_PATTERNS_STORAGE_KEY = "woicely_ticksy_generated_patterns";
const DEFAULT_PAGE_STORAGE_KEY = "woicely_ticksy_default_page";

interface DefaultPageConfig {
  notepad: NotepadSelection;
  penColor: string;
}

const views: { id: View; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "upcoming", label: "Upcoming" },
  { id: "completed", label: "Completed" },
  { id: "all", label: "All tasks" },
];

function getPriorityLabel(priority: number): string {
  if (priority === 1) return "High";
  if (priority === 3) return "Low";
  return "Medium";
}

function readDefaultPageConfig(): DefaultPageConfig | null {
  try {
    const raw = localStorage.getItem(DEFAULT_PAGE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DefaultPageConfig>;
      if (parsed.notepad && typeof parsed.notepad.color === "string") {
        return {
          notepad: parsed.notepad,
          penColor: parsed.penColor || "#1E293B",
        };
      }
    }
  } catch {
    // Ignore storage errors.
  }
  return null;
}

function readInitialNotepad(): NotepadSelection {
  const pinned = readDefaultPageConfig();
  if (pinned) return pinned.notepad;
  try {
    const raw = localStorage.getItem(NOTEPAD_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<NotepadSelection>;
      if (parsed && typeof parsed.color === "string") {
        return {
          category: parsed.category ?? "pastel",
          color: parsed.color,
          pattern: parsed.pattern ?? "ruled",
          customPatternSvgDataUrl: parsed.customPatternSvgDataUrl,
          customPatternLabel: parsed.customPatternLabel,
        };
      }
    }
  } catch {
    // Ignore storage failures.
  }
  return { category: "pastel", color: "#FDF3D7", pattern: "ruled" };
}

function readInitialPenColor(): string {
  const pinned = readDefaultPageConfig();
  if (pinned) return pinned.penColor;
  try {
    const saved = localStorage.getItem(PEN_INK_STORAGE_KEY);
    if (saved) return saved;
  } catch {
    // Ignore storage failures.
  }
  return "#1E293B";
}

function readSavedGeneratedPatterns(): SavedGeneratedPattern[] {
  try {
    const raw = localStorage.getItem(GENERATED_PATTERNS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SavedGeneratedPattern[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore storage failures.
  }
  return [];
}

function findMatchingTask(list: TodoTask[], rawQuery: string): TodoTask | null {
  const normalized = rawQuery.toLowerCase().trim();
  if (!normalized || /^(?:this|that|it|last\s+one|latest)$/i.test(normalized)) {
    return list[list.length - 1] ?? null;
  }
  return (
    list.find(
      (task) =>
        task.title.toLowerCase().includes(normalized) ||
        normalized.includes(task.title.toLowerCase()),
    ) ?? null
  );
}

interface TodoPageProps {
  embedded?: boolean;
  onVoiceCommand?: (action: VoiceCommandAction) => void;
  pendingHandoff?: PendingAgentHandoff | null;
  onConsumeHandoff?: () => void;
}

export function TodoPage({
  embedded = false,
  onVoiceCommand,
  pendingHandoff,
  onConsumeHandoff,
}: TodoPageProps) {
  const { user } = useAuth();
  const { colorMode, toggleColorMode } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [notepad, setNotepad] = useState<NotepadSelection>(readInitialNotepad);
  const [penColor, setPenColor] = useState<string>(readInitialPenColor);
  const [generatedPatterns, setGeneratedPatterns] = useState<SavedGeneratedPattern[]>(
    readSavedGeneratedPatterns,
  );
  const [defaultPage, setDefaultPage] = useState<DefaultPageConfig | null>(
    readDefaultPageConfig,
  );
  const [patternPromptInput, setPatternPromptInput] = useState("");
  const [customizerOpen, setCustomizerOpen] = useState(false);

  const [view, setView] = useState<View>("today");
  const [tasks, setTasks] = useState<TodoTask[]>([]);
  const [newTask, setNewTask] = useState("");
  const [demoWriteText, setDemoWriteText] = useState("");
  const [revealedCount, setRevealedCount] = useState(0);
  const [showNextStep, setShowNextStep] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isAdding, setIsAdding] = useState(false);
  const [busyTaskIds, setBusyTaskIds] = useState<number[]>([]);
  const [error, setError] = useState("");
  const tasksRef = useRef<TodoTask[]>(tasks);
  tasksRef.current = tasks;
  const handoffConsumedRef = useRef<number | null>(null);
  const mutedRef = useRef(false);

  function updatePenColor(nextInk: string) {
    setPenColor(nextInk);
    try {
      localStorage.setItem(PEN_INK_STORAGE_KEY, nextInk);
    } catch {
      // Non-fatal.
    }
  }

  function updateNotepad(next: NotepadSelection) {
    setNotepad(next);
    try {
      localStorage.setItem(NOTEPAD_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Non-fatal.
    }

    const willBeDark =
      next.category === "dark" || isDarkHexColor(next.color);
    if (willBeDark && penColor === "#1E293B") {
      updatePenColor("#F8FAFC");
    } else if (!willBeDark && penColor === "#F8FAFC") {
      updatePenColor("#1E293B");
    }
  }

  function savePatternToGallery(selection: NotepadSelection) {
    if (selection.pattern !== "custom" || !selection.customPatternSvgDataUrl) {
      return;
    }
    const label = selection.customPatternLabel || "Custom pattern";
    setGeneratedPatterns((prev) => {
      const filtered = prev.filter(
        (item) => item.label.toLowerCase() !== label.toLowerCase(),
      );
      const next: SavedGeneratedPattern[] = [
        {
          id: `pat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          label,
          selection,
        },
        ...filtered,
      ].slice(0, 12);
      try {
        localStorage.setItem(GENERATED_PATTERNS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Non-fatal.
      }
      return next;
    });
  }

  function removeGeneratedPattern(id: string) {
    setGeneratedPatterns((prev) => {
      const next = prev.filter((p) => p.id !== id);
      try {
        localStorage.setItem(GENERATED_PATTERNS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Non-fatal.
      }
      return next;
    });
  }

  function pinAsDefaultPage(sel: NotepadSelection, ink: string = penColor) {
    const config: DefaultPageConfig = { notepad: sel, penColor: ink };
    setDefaultPage(config);
    updateNotepad(sel);
    try {
      localStorage.setItem(DEFAULT_PAGE_STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Non-fatal.
    }
  }

  function clearDefaultPage() {
    setDefaultPage(null);
    try {
      localStorage.removeItem(DEFAULT_PAGE_STORAGE_KEY);
    } catch {
      // Non-fatal.
    }
  }

  const handleQuickAddItems = useCallback(
    async (items: ExtractedChecklistItem[]): Promise<string[]> => {
      if (items.length === 0) return [];
      const todayDate = getLocalDate();
      const nowIso = new Date().toISOString();

      const tempPairs = items.map((item, idx) => {
        const tempId = -(Date.now() + idx + Math.floor(Math.random() * 1000));
        const optimistic: TodoTask = {
          id: tempId,
          title: item.title,
          notes: null,
          category: item.category ?? "Personal",
          priority: item.priority ?? 2,
          due_date: item.dueDate ?? (item.dueToday ? todayDate : null),
          due_time: item.dueTime ?? null,
          recurrence: item.recurrence ?? null,
          completed: false,
          completed_at: null,
          created_at: nowIso,
          updated_at: nowIso,
        };
        return { tempId, item, optimistic };
      });

      setTasks((previous) => [
        ...previous,
        ...tempPairs.map((pair) => pair.optimistic),
      ]);
      setError("");

      const savedTitles: string[] = [];
      for (const pair of tempPairs) {
        try {
          const saved = await createTask({
            title: pair.item.title,
            category: pair.item.category ?? "Personal",
            priority: pair.item.priority ?? 2,
            due_date: pair.item.dueDate ?? (pair.item.dueToday ? todayDate : null),
            due_time: pair.item.dueTime ?? null,
            recurrence: pair.item.recurrence ?? null,
          });
          setTasks((previous) =>
            previous.map((t) => (t.id === pair.tempId ? saved : t)),
          );
          savedTitles.push(saved.title);
        } catch (err) {
          setTasks((previous) =>
            previous.filter((t) => t.id !== pair.tempId),
          );
          setError(
            err instanceof Error ? err.message : "Could not save your task.",
          );
        }
      }

      return savedTitles;
    },
    [],
  );

  const handleCompleteByTitle = useCallback(
    async (query: string): Promise<string | null> => {
      const target = findMatchingTask(
        tasksRef.current.filter((t) => !t.completed),
        query,
      );
      if (!target) {
        return null;
      }

      if (!mutedRef.current) {
        playCheckmarkSound();
      }
      setTasks((previous) =>
        previous.map((item) =>
          item.id === target.id ? { ...item, completed: true } : item,
        ),
      );
      try {
        const updated = await completeTask(target.id);
        setTasks((previous) =>
          previous.map((item) => (item.id === target.id ? updated : item)),
        );
      } catch (err) {
        setTasks((previous) =>
          previous.map((item) => (item.id === target.id ? target : item)),
        );
        setError(
          err instanceof Error ? err.message : "Could not check off task.",
        );
        return null;
      }
      return target.title;
    },
    [],
  );

  const handleUncompleteByTitle = useCallback(
    async (query: string): Promise<string | null> => {
      const target = findMatchingTask(
        tasksRef.current.filter((t) => t.completed),
        query,
      );
      if (!target) {
        return null;
      }

      setTasks((previous) =>
        previous.map((item) =>
          item.id === target.id ? { ...item, completed: false } : item,
        ),
      );
      try {
        const updated = await uncompleteTask(target.id);
        setTasks((previous) =>
          previous.map((item) => (item.id === target.id ? updated : item)),
        );
      } catch (err) {
        setTasks((previous) =>
          previous.map((item) => (item.id === target.id ? target : item)),
        );
        setError(
          err instanceof Error ? err.message : "Could not uncheck task.",
        );
        return null;
      }
      return target.title;
    },
    [],
  );

  const handleEditTaskByQuery = useCallback(
    async (targetQuery: string, newTitle: string): Promise<string | null> => {
      const target = findMatchingTask(tasksRef.current, targetQuery);
      if (!target) {
        return null;
      }

      setTasks((previous) =>
        previous.map((item) =>
          item.id === target.id ? { ...item, title: newTitle } : item,
        ),
      );
      try {
        const updated = await updateTask(target.id, { title: newTitle });
        setTasks((previous) =>
          previous.map((item) => (item.id === target.id ? updated : item)),
        );
        return updated.title;
      } catch (err) {
        setTasks((previous) =>
          previous.map((item) => (item.id === target.id ? target : item)),
        );
        setError(
          err instanceof Error ? err.message : "Could not edit task.",
        );
        return null;
      }
    },
    [],
  );

  const handleDeleteTaskByQuery = useCallback(
    async (query: string): Promise<string | null> => {
      const target = findMatchingTask(tasksRef.current, query);
      if (!target) {
        return null;
      }

      setTasks((previous) => previous.filter((item) => item.id !== target.id));
      try {
        await deleteTask(target.id);
        return target.title;
      } catch (err) {
        setTasks((previous) => [...previous, target]);
        setError(
          err instanceof Error ? err.message : "Could not delete task.",
        );
        return null;
      }
    },
    [],
  );

  const handleCustomizeNotepad = useCallback(
    (prompt: string): string | null => {
      if (/\b(?:another|different|new)\s+pattern\b/i.test(prompt)) {
        const cycle = ["bananas", "florals", "pines", "leaves"] as const;
        const currentIndex = cycle.indexOf(notepad.pattern as (typeof cycle)[number]);
        const nextPattern = cycle[(currentIndex + 1 + cycle.length) % cycle.length];
        const nextSelection: NotepadSelection = {
          category: "pattern",
          color: notepad.color,
          pattern: nextPattern,
        };
        updateNotepad(nextSelection);
        return `Changed your notepad to a different ${nextPattern} pattern.`;
      }
      const generated = generateCustomStyleFromVoice(prompt);
      if (!generated) return null;
      const nextSel = generated.notepad;
      const nextInk = generated.penColor ?? penColor;
      if (nextSel) {
        updateNotepad(nextSel);
        savePatternToGallery(nextSel);
        if (/\bdefault\b/i.test(prompt)) {
          pinAsDefaultPage(nextSel, nextInk);
        }
      }
      if (generated.penColor) {
        updatePenColor(generated.penColor);
        if (!nextSel && /\bdefault\b/i.test(prompt)) {
          pinAsDefaultPage(notepad, generated.penColor);
        }
      }
      return generated.description;
    },
    [notepad, penColor],
  );

  const handleReadSummary = useCallback((scope: "all" | "today" | "completed_today" | "important" | "next"): string => {
    const all = tasksRef.current;
    const today = getLocalDate();
    const todayTasks = all.filter((task) => task.due_date === today);
    let selected = scope === "all" ? all.filter((task) => !task.completed)
      : scope === "completed_today" ? all.filter((task) => task.completed && task.completed_at?.slice(0, 10) === today)
      : scope === "important" ? todayTasks.filter((task) => !task.completed && task.priority === 1)
      : scope === "next" ? all.filter((task) => !task.completed).sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999")).slice(0, 1)
      : todayTasks.filter((task) => !task.completed);
    if (selected.length === 0) {
      if (scope === "completed_today") return "You haven't completed any tasks today yet.";
      if (scope === "important") return "You have no high-priority tasks due today. You're doing great.";
      if (scope === "next") return "You don't have any pending tasks. Enjoy the free time!";
      return scope === "today" ? "You're all caught up for today. Nothing is left on your list." : "Your list is clear. You have no pending tasks.";
    }
    const sample = selected.slice(0, 6).map((task) => task.title).join(", ");
    const lead = scope === "completed_today" ? `You've completed ${selected.length} ${selected.length === 1 ? "task" : "tasks"} today` : scope === "important" ? `You have ${selected.length} important ${selected.length === 1 ? "task" : "tasks"} today` : scope === "next" ? "Your next task is" : `You have ${selected.length} ${selected.length === 1 ? "task" : "tasks"}`;
    return `${lead}: ${sample}.`;
  }, []);

  const handleRouteCommand = useCallback(
    (action: VoiceCommandAction) => {
      if (onVoiceCommand) {
        onVoiceCommand(action);
        return;
      }
      if (action.type === "set_theme") {
        if (action.mode !== colorMode) {
          toggleColorMode();
        }
        return;
      }
      if (action.type === "open_home") {
        navigate("/app", { state: { manualHome: true } });
        return;
      }
      if (action.type === "open_agent" && action.agentId !== "todo") {
        navigate(`/app/agents/${action.agentId}`, {
          state: {
            pendingHandoff:
              action.forwardText ||
              action.sourceLang ||
              action.targetLang ||
              action.customTargetName
                ? {
                    targetAgentId: action.agentId,
                    sourceLang: action.sourceLang,
                    targetLang: action.targetLang,
                    customTargetName: action.customTargetName,
                    forwardText: action.forwardText,
                    issuedAt: Date.now(),
                  }
                : null,
          },
        });
      }
    },
    [colorMode, navigate, onVoiceCommand, toggleColorMode],
  );

  const todoVoice = useTodoVoice({
    userName: user?.name || "there",
    onQuickAddTasks: handleQuickAddItems,
    onEditTask: handleEditTaskByQuery,
    onDeleteTask: handleDeleteTaskByQuery,
    onCompleteByTitle: handleCompleteByTitle,
    onUncompleteByTitle: handleUncompleteByTitle,
    onCustomizeNotepad: handleCustomizeNotepad,
    onReadSummary: handleReadSummary,
    onSelectView: setView,
    onRouteCommand: handleRouteCommand,
  });

  mutedRef.current = todoVoice.isMuted;

  useEffect(() => {
    let active = true;

    async function loadTasks() {
      setIsLoading(true);
      setError("");

      try {
        const result = await getTasks("all");
        if (active) {
          setTasks(result);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Could not load your tasks.",
          );
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void loadTasks();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const state = location.state as { pendingHandoff?: PendingAgentHandoff } | null;
    const handoff = pendingHandoff ?? state?.pendingHandoff;
    if (
      !handoff ||
      handoff.targetAgentId !== "todo" ||
      handoffConsumedRef.current === handoff.issuedAt
    ) {
      return;
    }
    handoffConsumedRef.current = handoff.issuedAt;
    setView("today");

    if (handoff.forwardText) {
      const items = extractShortChecklistItems(handoff.forwardText);
      if (items.length > 0) {
        void handleQuickAddItems(items);
      }
    }
    onConsumeHandoff?.();
  }, [handleQuickAddItems, location.state, onConsumeHandoff, pendingHandoff]);

  const rawTargetText = demoWriteText || todoVoice.transcript.trim() || newTask;

  // Typewriter reveal synced with moving pen + gentle paper scratch audio!
  useEffect(() => {
    if (!rawTargetText) {
      setRevealedCount(0);
      return;
    }
    if (revealedCount >= rawTargetText.length) {
      if (revealedCount > rawTargetText.length) {
        setRevealedCount(rawTargetText.length);
      }
      return;
    }
    const timer = window.setTimeout(() => {
      setRevealedCount((prev) => Math.min(rawTargetText.length, prev + 1));
      if (!todoVoice.isMuted) {
        playWritingScratchSound();
      }
    }, 24);
    return () => window.clearTimeout(timer);
  }, [rawTargetText, revealedCount, todoVoice.isMuted]);

  function startDemoWriting() {
    const sample = "Buy milk today & schedule dentist at 4 PM";
    setRevealedCount(0);
    setDemoWriteText(sample);
    window.setTimeout(() => {
      setDemoWriteText((curr) => (curr === sample ? "" : curr));
    }, 2600);
  }

  function handleGeneratePatternFromInput() {
    const prompt = patternPromptInput.trim();
    if (!prompt) return;
    handleCustomizeNotepad(`generate ${prompt}`);
    setPatternPromptInput("");
  }

  async function addTask() {
    const title = newTask.trim();
    if (!title || isAdding) return;

    setIsAdding(true);
    setNewTask("");
    try {
      const items = extractShortChecklistItems(title);
      await handleQuickAddItems(
        items.length > 0 ? items : [{ title, dueToday: false }],
      );
    } finally {
      setIsAdding(false);
    }
  }

  async function toggleTask(task: TodoTask) {
    if (task.id < 0 || busyTaskIds.includes(task.id)) return;

    const nextCompleted = !task.completed;
    if (nextCompleted && !todoVoice.isMuted) {
      playCheckmarkSound();
    }
    setTasks((previous) =>
      previous.map((item) =>
        item.id === task.id ? { ...item, completed: nextCompleted } : item,
      ),
    );
    setBusyTaskIds((previous) => [...previous, task.id]);
    setError("");

    try {
      const updatedTask = task.completed
        ? await uncompleteTask(task.id)
        : await completeTask(task.id);

      setTasks((previous) =>
        previous.map((item) => (item.id === task.id ? updatedTask : item)),
      );
    } catch (err) {
      setTasks((previous) =>
        previous.map((item) => (item.id === task.id ? task : item)),
      );
      setError(
        err instanceof Error ? err.message : "Could not update this task.",
      );
    } finally {
      setBusyTaskIds((previous) => previous.filter((id) => id !== task.id));
    }
  }

  async function handleRemoveTask(task: TodoTask) {
    if (task.id < 0 || busyTaskIds.includes(task.id)) return;
    setTasks((previous) => previous.filter((item) => item.id !== task.id));
    try {
      await deleteTask(task.id);
    } catch (err) {
      setTasks((previous) => [...previous, task]);
      setError(
        err instanceof Error ? err.message : "Could not remove this task.",
      );
    }
  }

  function retryLoading() {
    setIsLoading(true);
    setError("");

    getTasks("all")
      .then((result) => {
        setTasks(result);
      })
      .catch((err) => {
        setError(
          err instanceof Error ? err.message : "Could not load your tasks.",
        );
      })
      .finally(() => {
        setIsLoading(false);
      });
  }

  const today = getLocalDate();

  const visibleTasks = tasks.filter((task) => {
    if (view === "completed") {
      return task.completed;
    }

    if (view === "today") {
      return !task.completed && (!task.due_date || task.due_date <= today);
    }

    if (view === "upcoming") {
      return (
        !task.completed &&
        task.due_date !== null &&
        task.due_date > today
      );
    }

    return true;
  });

  const completedCount = tasks.filter((task) => task.completed).length;
  const pendingCount = tasks.filter((task) => !task.completed).length;
  const highPriorityCount = tasks.filter(
    (task) => task.priority === 1 && !task.completed,
  ).length;

  const nextTask =
    tasks
      .filter((task) => !task.completed)
      .sort((a, b) => {
        const dateA = a.due_date || today;
        const dateB = b.due_date || today;

        if (dateA !== dateB) {
          return dateA.localeCompare(dateB);
        }

        const timeA = a.due_time || "23:59";
        const timeB = b.due_time || "23:59";

        if (timeA !== timeB) {
          return timeA.localeCompare(timeB);
        }

        return a.priority - b.priority;
      })[0] ?? null;

  const revealedDraft = rawTargetText.slice(0, revealedCount);
  const isActivelyAnimatingPen = Boolean(
    demoWriteText ||
      (rawTargetText.length > 0 && revealedCount < rawTargetText.length) ||
      todoVoice.phase === "saving" ||
      todoVoice.transcript.trim().length > 0,
  );

  const orbState: OrbState =
    todoVoice.phase === "saving"
      ? "thinking"
      : todoVoice.isSpeaking || todoVoice.phase === "speaking"
        ? "speaking"
        : todoVoice.phase === "listening" || isActivelyAnimatingPen
          ? "listening"
          : "idle";

  const orbIntensity = isActivelyAnimatingPen
    ? Math.max(todoVoice.voiceLevel, 0.62)
    : todoVoice.voiceLevel;

  const paperStyle = getNotepadPaperStyle(notepad);
  const isCurrentDefault =
    defaultPage !== null &&
    defaultPage.notepad.color === notepad.color &&
    defaultPage.notepad.pattern === notepad.pattern &&
    defaultPage.notepad.customPatternLabel === notepad.customPatternLabel &&
    defaultPage.penColor === penColor;

  return (
    <div className={`todo-planner ${embedded ? "embedded" : ""}`}>
      {!embedded && (
        <header className="todo-header">
          <div className="todo-brand">
            <Orb
              size="sm"
              state={orbState}
              intensity={orbIntensity}
              colors={TICKSY_ORB_COLORS}
            />
            <div>
              <Link to="/app" state={{ manualHome: true }} className="todo-back-link">
                ← Back to Woicely
              </Link>
              <span className="todo-eyebrow">WOICELY · VOICE CHECKLIST ASSISTANT</span>
              <h1>Ticksy</h1>
              <p className="todo-tagline">
                Speak naturally and Ticksy writes your short checklist onto a spiral notepad as you talk.
              </p>
            </div>
          </div>

          <div className="todo-header-actions">
            <ThemeToggle compact />
          </div>
        </header>
      )}

      {embedded && (
        <section className="ticksy-embedded-hero">
          <Orb
            size="md"
            state={orbState}
            intensity={orbIntensity}
            colors={TICKSY_ORB_COLORS}
          />
          <div>
            <span className="todo-eyebrow">VOICE CHECKLIST SECRETARY · LIVE MODE</span>
            <h1>Ticksy</h1>
            <p className="todo-tagline">
              Speak naturally — Ticksy turns thoughts into clean checkpoints on your spiral notepad and stays listening hands-free.
            </p>
          </div>
        </section>
      )}

      <main className={`todo-main ${embedded ? "embedded" : ""}`}>
        <section className="todo-stats">
          <article className="todo-stat-card">
            <span className="todo-stat-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2" />
                <path d="M12 20v2" />
                <path d="m4.93 4.93 1.41 1.41" />
                <path d="m17.66 17.66 1.41 1.41" />
                <path d="M2 12h2" />
                <path d="M20 12h2" />
                <path d="m6.34 17.66-1.41 1.41" />
                <path d="m19.07 4.93-1.41 1.41" />
              </svg>
            </span>
            <div>
              <span className="todo-stat-label">TO DO</span>
              <strong>{pendingCount}</strong>
              <small>still on your list</small>
            </div>
          </article>

          <article className="todo-stat-card">
            <span className="todo-stat-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" width="20" height="20">
                <path d="M20 6 9 17l-5-5" />
              </svg>
            </span>
            <div>
              <span className="todo-stat-label">COMPLETED</span>
              <strong>{completedCount}</strong>
              <small>things you&apos;ve finished</small>
            </div>
          </article>

          <article className="todo-stat-card todo-stat-priority">
            <span className="todo-stat-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
                <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
                <line x1="4" x2="4" y1="22" y2="15" />
              </svg>
            </span>
            <div>
              <span className="todo-stat-label">PRIORITIES</span>
              <strong>{highPriorityCount}</strong>
              <small>important tasks</small>
            </div>
          </article>
        </section>

        {error && (
          <div className="todo-api-message" role="alert">
            <p>{error}</p>
            <button type="button" onClick={retryLoading}>
              Retry
            </button>
          </div>
        )}

        <section className="todo-workspace-grid">
          <aside className="todo-voice-notepad" aria-label="Ticksy voice controls">
            <div className="todo-voice-hero">
              <Orb
                size="md"
                state={orbState}
                intensity={orbIntensity}
                colors={TICKSY_ORB_COLORS}
              />
              <div className="todo-voice-hero-copy">
                <span className="todo-live-pill">
                  {isActivelyAnimatingPen
                    ? "Writing on notepad..."
                    : todoVoice.phase === "listening"
                      ? "Live listening (always on)"
                      : todoVoice.phase === "speaking"
                        ? "Speaking..."
                        : "Ready"}
                </span>
                <h3>Hello, {user?.name || "there"}!</h3>
                <p>{todoVoice.message}</p>
              </div>
            </div>

            <div className="todo-dictation-box">
              <label htmlFor="ticksy-live-transcript" className="todo-dictation-label">
                Live secretary transcript
              </label>
              <div id="ticksy-live-transcript" className="todo-dictation-text">
                {todoVoice.transcript.trim()
                  ? todoVoice.transcript
                  : 'Try: "Umm I was telling you I wanted to buy milk" or "Generate rainbow pattern"'}
              </div>

              {todoVoice.livePreviewItems.length > 0 && (
                <div className="todo-live-previews">
                  <span className="todo-preview-kicker">Cleaned checkpoint:</span>
                  <div className="todo-preview-chips">
                    {todoVoice.livePreviewItems.map((item, idx) => (
                      <span key={`${idx}-${item.title}`} className="todo-preview-chip">
                        {item.title}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="todo-voice-actions">
              <button
                type="button"
                onClick={
                  todoVoice.isActive
                    ? todoVoice.stopVoice
                    : todoVoice.startVoice
                }
                disabled={todoVoice.phase === "saving"}
              >
                {todoVoice.isActive ? "Stop live voice" : "Start live voice"}
              </button>

              <button type="button" onClick={todoVoice.toggleMute}>
                {todoVoice.isMuted ? "Unmute" : "Mute voice & sound"}
              </button>
            </div>

            <div className="todo-quick-add todo-quick-add-compact">
              <input
                value={newTask}
                onChange={(event) => {
                  const nextVal = event.target.value;
                  setNewTask(nextVal);
                  if (!todoVoice.isMuted && nextVal.length > newTask.length) {
                    playWritingScratchSound();
                  }
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    void addTask();
                  }
                }}
                placeholder="Or type beside your notepad..."
                aria-label="New task"
                disabled={isAdding}
              />

              <button
                type="button"
                onClick={() => void addTask()}
                disabled={!newTask.trim() || isAdding}
              >
                {isAdding ? "Adding..." : "Add"}
              </button>
            </div>

            <p className="ticksy-voice-hints">
              Voice commands: &ldquo;Generate rainbow pattern&rdquo;, &ldquo;Edit milk to 2L milk&rdquo;, &ldquo;Check off milk&rdquo;, or &ldquo;Ticksy take me to Woicly&rdquo;.
            </p>

            {todoVoice.error && (
              <p className="todo-voice-error" role="alert">
                {todoVoice.error}
              </p>
            )}
          </aside>

          {/* Right Panel: Physical Ruled Spiral Notepad with Moving Pen & Pattern Gallery */}
          <div className="todo-list-section todo-list-beside">
            <div className="todo-section-heading">
              <div>
                <span className="todo-section-kicker">SPIRAL VOICE NOTEPAD</span>
                <h2>
                  {view === "today"
                    ? "Today's list"
                    : views.find((item) => item.id === view)?.label}
                </h2>
              </div>

              <span className="todo-task-count">
                {visibleTasks.length} {visibleTasks.length === 1 ? "item" : "items"}
              </span>
            </div>

            <nav className="todo-filters" aria-label="Task filters">
              {views.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className={view === item.id ? "active" : ""}
                  onClick={() => setView(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </nav>

            <div className="ticksy-notepad-wrapper">
              <div
                data-kit="ticksy-notepad-sheet"
                className={`ticksy-notepad-sheet ${paperStyle.darkSheet ? "dark-sheet" : ""}`}
                style={{
                  backgroundColor: paperStyle.backgroundColor,
                  backgroundImage: paperStyle.backgroundImage,
                  backgroundSize: paperStyle.backgroundSize,
                }}
              >
                <SpiralRingsSvg
                  ringColor={paperStyle.darkSheet ? "#CBD5E1" : "#111827"}
                />

                <div className="ticksy-sheet-toprule">
                  <div className="ticksy-pen-toolbar" aria-label="Pen ink colours">
                    <span
                      className="ticksy-pen-label"
                      style={{ color: paperStyle.darkSheet ? "#E2E8F0" : "#334155" }}
                    >
                      Pen ink:
                    </span>
                    {PEN_INK_OPTIONS.map((ink) => (
                      <button
                        key={ink.id}
                        type="button"
                        title={ink.label}
                        aria-label={`Use ${ink.label} pen ink`}
                        className={`ticksy-ink-swatch ${penColor === ink.color ? "selected" : ""}`}
                        style={{ backgroundColor: ink.color }}
                        onClick={() => updatePenColor(ink.color)}
                      />
                    ))}
                    <label
                      className="ticksy-custom-ink-label"
                      style={{ color: paperStyle.darkSheet ? "#E2E8F0" : "#334155" }}
                    >
                      <input
                        type="color"
                        aria-label="Choose custom pen ink colour"
                        value={penColor}
                        onChange={(e) => updatePenColor(e.target.value)}
                      />
                      <span>Any ink</span>
                    </label>
                    <button
                      type="button"
                      className="ticksy-demo-btn"
                      onClick={startDemoWriting}
                    >
                      Demo write
                    </button>
                  </div>

                  <button
                    type="button"
                    className="todo-theme-button"
                    aria-expanded={customizerOpen}
                    onClick={() => setCustomizerOpen((open) => !open)}
                  >
                    <span className="todo-theme-dot" />
                    <span>{customizerOpen ? "Done" : "Notepad Style"}</span>
                  </button>
                </div>

                {customizerOpen && (
                  <div
                    className="ticksy-customize-panel"
                    aria-label="Customize spiral notepad"
                  >
                    <div className="ticksy-customize-group">
                      <div className="ticksy-group-head">
                        <h4>Pastel Colours</h4>
                        <div className="ticksy-default-actions">
                          <button
                            type="button"
                            className={`ticksy-paper-chip ${isCurrentDefault ? "selected" : ""}`}
                            onClick={() => pinAsDefaultPage(notepad, penColor)}
                          >
                            {isCurrentDefault ? "Default page" : "Make default page"}
                          </button>
                          {defaultPage && (
                            <button
                              type="button"
                              className="ticksy-paper-chip"
                              onClick={clearDefaultPage}
                            >
                              Reset default
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="ticksy-swatch-row">
                        {PASTEL_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            className={`ticksy-paper-chip ${
                              notepad.category === "pastel" &&
                              notepad.color.toLowerCase() === preset.color.toLowerCase()
                                ? "selected"
                                : ""
                            }`}
                            onClick={() =>
                              updateNotepad({
                                category: "pastel",
                                color: preset.color,
                                pattern: "ruled",
                              })
                            }
                          >
                            <span
                              className="ticksy-color-dot"
                              style={{ backgroundColor: preset.color }}
                            />
                            <span>{preset.label}</span>
                          </button>
                        ))}
                        <label className="ticksy-custom-color-label">
                          <input
                            type="color"
                            aria-label="Pick any pastel notepad colour"
                            value={notepad.category === "pastel" ? notepad.color : "#F5E6FF"}
                            onChange={(e) =>
                              updateNotepad({
                                category: "pastel",
                                color: e.target.value,
                                pattern: "ruled",
                              })
                            }
                          />
                          <span>Any pastel</span>
                        </label>
                      </div>
                    </div>

                    <div className="ticksy-customize-group">
                      <h4>Cute Patterns</h4>
                      <div className="ticksy-swatch-row">
                        {PATTERN_PRESETS.map((pat) => (
                          <button
                            key={pat.id}
                            type="button"
                            className={`ticksy-paper-chip ${
                              notepad.category === "pattern" &&
                              notepad.pattern === pat.id
                                ? "selected"
                                : ""
                            }`}
                            onClick={() =>
                              updateNotepad({
                                category: "pattern",
                                color: pat.baseColor,
                                pattern: pat.id,
                              })
                            }
                          >
                            <span
                              className="ticksy-color-dot"
                              style={{ backgroundColor: pat.baseColor }}
                            />
                            <span>{pat.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="ticksy-customize-group">
                      <h4>Generated Patterns (Your Creations)</h4>
                      <div className="ticksy-generate-bar">
                        <input
                          value={patternPromptInput}
                          onChange={(e) => setPatternPromptInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              handleGeneratePatternFromInput();
                            }
                          }}
                          placeholder="Type any pattern (e.g. rainbow, pink bananas, teddy bears)..."
                          aria-label="Generate notepad pattern"
                        />
                        <button
                          type="button"
                          onClick={handleGeneratePatternFromInput}
                          disabled={!patternPromptInput.trim()}
                        >
                          Generate
                        </button>
                      </div>
                      {generatedPatterns.length === 0 ? (
                        <p className="ticksy-empty-gen">
                          Say or type a pattern like &ldquo;rainbow pattern&rdquo; or &ldquo;pink bananas&rdquo; — it will be saved right here so you can reuse or pin it as your default page.
                        </p>
                      ) : (
                        <div className="ticksy-generated-grid">
                          {generatedPatterns.map((entry) => {
                            const isSelected =
                              notepad.pattern === "custom" &&
                              notepad.customPatternLabel === entry.label;
                            const isDefault =
                              defaultPage?.notepad.pattern === "custom" &&
                              defaultPage?.notepad.customPatternLabel === entry.label;
                            return (
                              <div
                                key={entry.id}
                                className={`ticksy-gen-card ${isSelected ? "selected" : ""}`}
                              >
                                <button
                                  type="button"
                                  className="ticksy-gen-apply"
                                  onClick={() => updateNotepad(entry.selection)}
                                >
                                  <span
                                    className="ticksy-color-dot"
                                    style={{ backgroundColor: entry.selection.color }}
                                  />
                                  <span>{entry.label}</span>
                                </button>
                                <button
                                  type="button"
                                  className={`ticksy-gen-default ${isDefault ? "pinned" : ""}`}
                                  onClick={() => pinAsDefaultPage(entry.selection, penColor)}
                                >
                                  {isDefault ? "Default" : "Set default"}
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Delete ${entry.label} pattern`}
                                  className="ticksy-gen-del"
                                  onClick={() => removeGeneratedPattern(entry.id)}
                                >
                                  ×
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="ticksy-customize-group">
                      <h4>Dark Colours</h4>
                      <div className="ticksy-swatch-row">
                        {DARK_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            className={`ticksy-paper-chip ${
                              notepad.category === "dark" &&
                              notepad.color.toLowerCase() === preset.color.toLowerCase()
                                ? "selected"
                                : ""
                            }`}
                            onClick={() =>
                              updateNotepad({
                                category: "dark",
                                color: preset.color,
                                pattern: "ruled",
                              })
                            }
                          >
                            <span
                              className="ticksy-color-dot"
                              style={{ backgroundColor: preset.color }}
                            />
                            <span>{preset.label}</span>
                          </button>
                        ))}
                        <label className="ticksy-custom-color-label">
                          <input
                            type="color"
                            aria-label="Pick any dark notepad colour"
                            value={notepad.category === "dark" ? notepad.color : "#111827"}
                            onChange={(e) =>
                              updateNotepad({
                                category: "dark",
                                color: e.target.value,
                                pattern: "ruled",
                              })
                            }
                          />
                          <span>Any dark</span>
                        </label>
                      </div>
                    </div>
                  </div>
                )}

                <div className="todo-task-list ticksy-lined-rows">
                  {isLoading ? (
                    <div className="todo-empty" style={{ color: penColor }}>
                      <h3>Opening your notepad...</h3>
                      <p>Fetching your checklist items.</p>
                    </div>
                  ) : visibleTasks.length === 0 && !rawTargetText ? (
                    <div className="todo-empty" style={{ color: penColor }}>
                      <h3>Fresh lined page</h3>
                      <p>
                        Speak a task or tap &ldquo;Demo write&rdquo; to watch &amp; hear the pen write right on these lines.
                      </p>
                    </div>
                  ) : (
                    visibleTasks.map((task) => {
                      const priorityLabel = getPriorityLabel(task.priority);

                      return (
                        <article
                          className={`todo-task-card ${task.completed ? "completed" : ""}`}
                          key={task.id}
                        >
                          <button
                            type="button"
                            className="todo-task-check"
                            aria-label={
                              task.completed
                                ? `Uncheck ${task.title}`
                                : `Check ${task.title}`
                            }
                            style={{
                              borderColor: penColor,
                              backgroundColor: task.completed ? penColor : "transparent",
                            }}
                            disabled={busyTaskIds.includes(task.id) || task.id < 0}
                            onClick={() => void toggleTask(task)}
                          >
                            {task.completed && (
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" width="14" height="14" aria-hidden="true">
                                <path d="M20 6 9 17l-5-5" />
                              </svg>
                            )}
                          </button>

                          <div className="todo-task-info">
                            <h3 style={{ color: penColor }}>{task.title}</h3>

                            <div className="todo-task-meta">
                              {task.due_date && (
                                <span className="todo-category">
                                  {task.due_date === today ? "Today" : task.due_date}
                                </span>
                              )}

                              <span
                                className={`todo-priority priority-${priorityLabel.toLowerCase()}`}
                              >
                                {priorityLabel}
                              </span>
                            </div>
                          </div>

                          <div className="todo-card-actions">
                            <button
                              type="button"
                              className={`todo-check-pill ${task.completed ? "checked" : ""}`}
                              disabled={busyTaskIds.includes(task.id) || task.id < 0}
                              onClick={() => void toggleTask(task)}
                            >
                              {task.completed ? "Checked" : "Check"}
                            </button>
                            <button
                              type="button"
                              className="todo-delete-btn"
                              aria-label={`Remove ${task.title}`}
                              disabled={busyTaskIds.includes(task.id) || task.id < 0}
                              onClick={() => void handleRemoveTask(task)}
                            >
                              ×
                            </button>
                          </div>
                        </article>
                      );
                    })
                  )}

                  <div className="ticksy-active-paper-line" aria-live="polite">
                    <span className="ticksy-paper-checkbox" style={{ borderColor: penColor }}>
                      {" "}
                    </span>
                    <span className="ticksy-handwritten-draft" style={{ color: penColor }}>
                      {rawTargetText ? (
                        <>
                          <span>{revealedDraft}</span>
                          <TicksyInlineMovingPen
                            inkColor={penColor}
                            isWriting={isActivelyAnimatingPen}
                          />
                        </>
                      ) : (
                        <>
                          <span className="ticksy-draft-placeholder">
                            Listening — speak and watch the pen write here...
                          </span>
                          <TicksyInlineMovingPen
                            inkColor={penColor}
                            isWriting={todoVoice.phase === "listening"}
                          />
                        </>
                      )}
                    </span>
                  </div>
                </div>

                <div className="ticksy-sheet-curl" aria-hidden="true" />
              </div>
            </div>
          </div>
        </section>

        <section className="todo-forgot-card">
          <span className="todo-forgot-symbol" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="22" height="22">
              <circle cx="12" cy="12" r="9" />
              <polyline points="12 7 12 12 15 15" />
            </svg>
          </span>

          <div>
            <h3>Lost track of your day?</h3>
            <p>Let&apos;s pick one small checkpoint to focus on next.</p>
          </div>

          <button
            type="button"
            className="todo-forgot-note"
            onClick={() => setShowNextStep((previous) => !previous)}
          >
            {showNextStep ? "Hide suggestion" : "What's next?"}
          </button>

          {showNextStep && (
            <div className="todo-next-step">
              {nextTask ? (
                <>
                  <span className="todo-section-kicker">YOUR NEXT STEP</span>

                  <h3>{nextTask.title}</h3>

                  <p>
                    {nextTask.due_date
                      ? `Due ${nextTask.due_date}`
                      : "Today's checklist"}
                    {nextTask.due_time
                      ? ` at ${nextTask.due_time.slice(0, 5)}`
                      : ""}
                  </p>

                  <span
                    className={`todo-priority priority-${getPriorityLabel(
                      nextTask.priority,
                    ).toLowerCase()}`}
                  >
                    {getPriorityLabel(nextTask.priority)} priority
                  </span>

                  <p>Take it one step at a time. You&apos;ve got this!</p>

                  <button
                    type="button"
                    onClick={() => void toggleTask(nextTask)}
                    disabled={busyTaskIds.includes(nextTask.id)}
                  >
                    {busyTaskIds.includes(nextTask.id)
                      ? "Updating..."
                      : "Check as completed"}
                  </button>
                </>
              ) : (
                <>
                  <span className="todo-section-kicker">ALL CAUGHT UP</span>
                  <h3>Your checklist is clear!</h3>
                  <p>
                    You don&apos;t have any pending tasks. Take a break or speak a new one anytime.
                  </p>
                </>
              )}
            </div>
          )}
        </section>

        <footer className="todo-footer">
          <span>Say it once, check it off.</span>
          <span>TICKSY BY WOICELY</span>
        </footer>
      </main>
    </div>
  );
}

export default TodoPage;
