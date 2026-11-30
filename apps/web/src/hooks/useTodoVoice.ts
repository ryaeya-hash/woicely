
import { useCallback, useEffect, useRef, useState } from "react";
import { createTask, type TodoTask } from "../lib/todo";
import { getVoiceServiceForAgent } from "../voice";
import type { VoiceError } from "../voice/VoiceService";
import { resolveVoiceLocale } from "../voice/languages";

type VoicePhase = "idle" | "listening" | "confirming" | "saving";

function splitTasks(transcript: string): string[] {
  const cleaned = transcript
    .replace(
      /^(please\s+)?(add|remind me to|i need to|i have to|i want to)\s+/i,
      "",
    )
    .trim();

  return cleaned
    .split(/,|;|\band then\b|\bthen\b|\band\b/gi)
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => item.charAt(0).toUpperCase() + item.slice(1));
}

function getVoiceErrorMessage(error: VoiceError): string {
  return error.fix ? `${error.message} ${error.fix}` : error.message;
}

export function useTodoVoice(
  onTasksSaved: (tasks: TodoTask[]) => void,
  userName = "there",
) {
  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [message, setMessage] = useState("");
  const [transcript, setTranscript] = useState("");
  const [pendingTasks, setPendingTasks] = useState<string[]>([]);
  const [error, setError] = useState("");

  const service = getVoiceServiceForAgent("todo");

  const activeRef = useRef(false);
  const phaseRef = useRef<VoicePhase>("idle");
  const awaitingConfirmationRef = useRef(false);
  const pendingRef = useRef<string[]>([]);
  const onTasksSavedRef = useRef(onTasksSaved);
  const listenRef = useRef<() => void>(() => {});

  useEffect(() => {
    onTasksSavedRef.current = onTasksSaved;
  }, [onTasksSaved]);

  const updatePhase = useCallback((next: VoicePhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const stopVoice = useCallback(() => {
    activeRef.current = false;
    awaitingConfirmationRef.current = false;
    service.stopListening();
    service.stopSpeaking();
    updatePhase("idle");
    setMessage("Voice assistant stopped.");
  }, [service, updatePhase]);

  const saveTasks = useCallback(async () => {
    const titles = [...pendingRef.current];

    if (titles.length === 0) return;

    awaitingConfirmationRef.current = false;
    service.stopListening();
    updatePhase("saving");
    setMessage("Saving your tasks...");
    setError("");

    try {
      const createdTasks: TodoTask[] = [];

      for (const title of titles) {
        const task = await createTask({
          title,
          category: "Personal",
          priority: 2,
        });

        createdTasks.push(task);
      }

      onTasksSavedRef.current(createdTasks);
      pendingRef.current = [];
      setPendingTasks([]);

      const successMessage = `Done! I've added ${createdTasks.length} ${
        createdTasks.length === 1 ? "task" : "tasks"
      } to your list.`;

      setMessage(successMessage);

      service.speak(successMessage, resolveVoiceLocale("en"), {
        onEnd: () => {
          if (activeRef.current) {
            listenRef.current();
          } else {
            updatePhase("idle");
          }
        },
      });
    } catch (err) {
      awaitingConfirmationRef.current = true;
      setError(
        err instanceof Error ? err.message : "I couldn't save your tasks.",
      );
      setMessage("I couldn't save those tasks. Please try again.");
      updatePhase("confirming");
    }
  }, [service, updatePhase]);

  const cancelTasks = useCallback(() => {
    awaitingConfirmationRef.current = false;
    service.stopListening();

    pendingRef.current = [];
    setPendingTasks([]);
    setTranscript("");
    setMessage("Okay, I haven't saved those tasks.");

    if (activeRef.current) {
      service.speak(
        "No problem. Those tasks have not been saved.",
        resolveVoiceLocale("en"),
        {
          onEnd: () => {
            if (activeRef.current) {
              listenRef.current();
            }
          },
        },
      );
    } else {
      updatePhase("idle");
    }
  }, [service, updatePhase]);

  const listen = useCallback(() => {
    if (!activeRef.current) return;

    if (!service.isSupported()) {
      setError(
        "Speech recognition isn't supported in this browser. Try Microsoft Edge or Google Chrome.",
      );
      activeRef.current = false;
      updatePhase("idle");
      return;
    }

    const isConfirming = awaitingConfirmationRef.current;

    setError("");
    setTranscript("");
    setMessage(
      isConfirming
        ? 'Listening for "yes" or "no"...'
        : "I'm listening. Tell me what you need to get done.",
    );
    updatePhase(isConfirming ? "confirming" : "listening");

    const started = service.startListening("en", {
      onInterim: (text) => {
        setTranscript(text);
      },

      onFinal: (text) => {
        const spokenText = text.trim();
        setTranscript(spokenText);

        if (!spokenText || !activeRef.current) return;

        // Handle confirmation BEFORE treating speech as a new task.
        if (awaitingConfirmationRef.current) {
          const answer = spokenText
            .toLowerCase()
            .replace(/[.!?]/g, "")
            .trim();

          if (/^(yes|yeah|yep|correct|save|okay|ok|sure|yes please)$/.test(answer)) {
            void saveTasks();
            return;
          }

          if (/^(no|nope|cancel|don't save|do not save|no thanks)$/.test(answer)) {
            cancelTasks();
            return;
          }

          setMessage('Please say "yes" to save or "no" to cancel.');

          service.speak(
            "Please say yes to save these tasks, or no to cancel.",
            resolveVoiceLocale("en"),
            {
              onEnd: () => {
                if (activeRef.current) listenRef.current();
              },
            },
          );

          return;
        }

        const extractedTasks = splitTasks(spokenText);

        if (extractedTasks.length === 0) {
          setMessage("I didn't catch a task. Please try again.");

          service.speak(
            "I didn't catch that. Please say your task again.",
            resolveVoiceLocale("en"),
            {
              onEnd: () => {
                if (activeRef.current) listenRef.current();
              },
            },
          );

          return;
        }

        pendingRef.current = extractedTasks;
        setPendingTasks(extractedTasks);

        // Keep confirmation active while the assistant reads back the tasks.
        awaitingConfirmationRef.current = true;
        updatePhase("confirming");

        const readback = `I heard ${extractedTasks.length} ${
          extractedTasks.length === 1 ? "task" : "tasks"
        }: ${extractedTasks.join(". ")}. Should I save them?`;

        setMessage(readback);

        service.speak(readback, resolveVoiceLocale("en"), {
          onEnd: () => {
            if (activeRef.current) listenRef.current();
          },
        });
      },

      onError: (voiceError) => {
        setError(getVoiceErrorMessage(voiceError));
        activeRef.current = false;
        updatePhase("idle");
      },

      onEnd: () => {
        // Do not reset the confirmation phase while waiting for yes/no.
        if (
          phaseRef.current === "listening" &&
          !awaitingConfirmationRef.current
        ) {
          updatePhase("idle");
        }
      },
    });

    if (!started) {
      updatePhase("idle");
    }
  }, [cancelTasks, saveTasks, service, updatePhase]);

  listenRef.current = listen;

  const startVoice = useCallback(() => {
    if (phaseRef.current !== "idle") return;

    setError("");
    setTranscript("");
    setPendingTasks([]);
    pendingRef.current = [];
    awaitingConfirmationRef.current = false;
    activeRef.current = true;

    if (!service.isSupported()) {
      setError(
        "Voice recognition isn't supported here. Please use Edge or Chrome.",
      );
      activeRef.current = false;
      return;
    }

    const greeting = `Hello ${userName}! Welcome to your list. What would you like to get done today?`;

    updatePhase("listening");
    setMessage(greeting);

    service.speak(greeting, resolveVoiceLocale("en"), {
      onEnd: () => {
        if (activeRef.current) listenRef.current();
      },
      onError: () => {
        if (activeRef.current) listenRef.current();
      },
      onNoVoice: () => {
        if (activeRef.current) listenRef.current();
      },
    });
  }, [service, updatePhase, userName]);

  const confirmTasks = useCallback(() => {
    void saveTasks();
  }, [saveTasks]);

  useEffect(() => {
    startVoice();

    return () => {
      activeRef.current = false;
      awaitingConfirmationRef.current = false;
      service.stopListening();
      service.stopSpeaking();
      updatePhase("idle");
    };
  }, [service, startVoice, updatePhase]);

  return {
    phase,
    message,
    transcript,
    pendingTasks,
    error,
    isActive: phase !== "idle",
    startVoice,
    stopVoice,
    confirmTasks,
    cancelTasks,
  };
}
