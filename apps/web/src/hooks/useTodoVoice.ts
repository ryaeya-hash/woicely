import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { nextGreetingSeed, pickAgentGreeting } from "../lib/agentGreetings";
import {
  extractShortChecklistItems,
  parseTodoVoiceCommand,
  type ExtractedChecklistItem,
} from "../lib/todoVoiceParser";
import type { VoiceCommandAction } from "../lib/voiceCommandRouter";
import {
  getVoiceServiceForAgent,
  hasUserTapped,
  markUserTapped,
  playWritingScratchSound,
  resolveVoiceLocale,
  startMicIntensityMeter,
  type VoiceError,
} from "../voice";

export type TodoVoicePhase = "idle" | "listening" | "speaking" | "saving";

function getVoiceErrorMessage(error: VoiceError): string {
  return error.fix ? `${error.message} ${error.fix}` : error.message;
}

interface UseTodoVoiceOptions {
  userName?: string;
  onQuickAddTasks: (items: ExtractedChecklistItem[]) => Promise<string[]>;
  onEditTask: (targetQuery: string, newTitle: string) => Promise<string | null>;
  onDeleteTask: (query: string) => Promise<string | null>;
  onCompleteByTitle: (query: string) => Promise<string | null>;
  onUncompleteByTitle: (query: string) => Promise<string | null>;
  onCustomizeNotepad: (prompt: string) => string | null;
  onReadSummary: (scope: "all" | "today" | "completed_today" | "important" | "next") => string;
  onSelectView: (view: "today" | "upcoming" | "completed" | "all") => void;
  onRouteCommand?: (action: VoiceCommandAction) => void;
}

/**
 * Continuous conversational live-agent voice hook for Ticksy:
 * - Auto-restarts recognition seamlessly across natural pauses (ChatGPT Live style)
 * - Differentiates casual chatter, navigation, pattern generation, and tasks cleanly
 * - Drives live mic amplitude + subtle paper scratch sound while words stream
 */
export function useTodoVoice({
  userName = "there",
  onQuickAddTasks,
  onEditTask,
  onDeleteTask,
  onCompleteByTitle,
  onUncompleteByTitle,
  onCustomizeNotepad,
  onReadSummary,
  onSelectView,
  onRouteCommand,
}: UseTodoVoiceOptions) {
  const [phase, setPhase] = useState<TodoVoicePhase>("idle");
  const [message, setMessage] = useState("");
  const [transcript, setTranscript] = useState("");
  const [voiceLevel, setVoiceLevel] = useState(0);
  const [error, setError] = useState("");
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [greetingSeed] = useState(() => nextGreetingSeed("todo"));

  const service = getVoiceServiceForAgent("todo");
  const activeRef = useRef(false);
  const phaseRef = useRef<TodoVoicePhase>("idle");
  const isSpeakingRef = useRef(false);
  const mutedRef = useRef(false);
  const mountedRef = useRef(true);
  const stopMeterRef = useRef<(() => void) | null>(null);
  const pulseTimerRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const consecutiveErrorsRef = useRef(0);
  const callbacksRef = useRef({
    onQuickAddTasks,
    onEditTask,
    onDeleteTask,
    onCompleteByTitle,
    onUncompleteByTitle,
    onCustomizeNotepad,
    onReadSummary,
    onSelectView,
    onRouteCommand,
  });
  callbacksRef.current = {
    onQuickAddTasks,
    onEditTask,
    onDeleteTask,
    onCompleteByTitle,
    onUncompleteByTitle,
    onCustomizeNotepad,
    onReadSummary,
    onSelectView,
    onRouteCommand,
  };

  const listenRef = useRef<() => void>(() => {});

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const stopMeter = useCallback(() => {
    if (stopMeterRef.current) {
      stopMeterRef.current();
      stopMeterRef.current = null;
    }
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
      pulseTimerRef.current = null;
    }
    setVoiceLevel(0);
  }, []);

  const updatePhase = useCallback((next: TodoVoicePhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const scheduleContinuousRestart = useCallback(() => {
    clearRestartTimer();
    if (!activeRef.current || isSpeakingRef.current || !mountedRef.current) {
      return;
    }
    restartTimerRef.current = window.setTimeout(() => {
      restartTimerRef.current = null;
      if (activeRef.current && !isSpeakingRef.current && mountedRef.current) {
        listenRef.current();
      }
    }, 140);
  }, [clearRestartTimer]);

  const speakShort = useCallback(
    (text: string, thenListen: boolean) => {
      clearRestartTimer();
      stopMeter();
      if (mutedRef.current) {
        isSpeakingRef.current = false;
        setIsSpeaking(false);
        if (thenListen && activeRef.current && mountedRef.current) {
          scheduleContinuousRestart();
        }
        return;
      }
      isSpeakingRef.current = true;
      setIsSpeaking(true);
      updatePhase("speaking");
      service.speak(
        text,
        resolveVoiceLocale("en"),
        {
          onStart: () => {
            isSpeakingRef.current = true;
            setIsSpeaking(true);
          },
          onEnd: () => {
            isSpeakingRef.current = false;
            setIsSpeaking(false);
            if (!mountedRef.current) return;
            if (thenListen && activeRef.current) {
              scheduleContinuousRestart();
            } else if (!activeRef.current) {
              updatePhase("idle");
            }
          },
          onError: () => {
            isSpeakingRef.current = false;
            setIsSpeaking(false);
            if (!mountedRef.current) return;
            if (thenListen && activeRef.current) {
              scheduleContinuousRestart();
            } else {
              updatePhase("idle");
            }
          },
          onNoVoice: () => {
            isSpeakingRef.current = false;
            setIsSpeaking(false);
            if (thenListen && activeRef.current && mountedRef.current) {
              scheduleContinuousRestart();
            }
          },
        },
        { rate: 1.16 },
      );
    },
    [clearRestartTimer, scheduleContinuousRestart, service, stopMeter, updatePhase],
  );

  const stopVoice = useCallback(() => {
    activeRef.current = false;
    isSpeakingRef.current = false;
    clearRestartTimer();
    stopMeter();
    service.stopListening();
    service.stopSpeaking();
    setIsSpeaking(false);
    updatePhase("idle");
  }, [clearRestartTimer, service, stopMeter, updatePhase]);

  const toggleMute = useCallback(() => {
    mutedRef.current = !mutedRef.current;
    setIsMuted(mutedRef.current);
    if (mutedRef.current) {
      service.stopSpeaking();
      isSpeakingRef.current = false;
      setIsSpeaking(false);
      if (activeRef.current && mountedRef.current) {
        scheduleContinuousRestart();
      }
    }
  }, [scheduleContinuousRestart, service]);

  const listen = useCallback(() => {
    if (!activeRef.current || isSpeakingRef.current || !mountedRef.current) {
      return;
    }

    if (!service.isSupported()) {
      setError(
        "Voice recognition isn't supported here. Try Microsoft Edge or Google Chrome.",
      );
      activeRef.current = false;
      updatePhase("idle");
      return;
    }

    setError("");
    updatePhase("listening");

    const started = service.startListening("en", {
      onAudioReady: () => {
        consecutiveErrorsRef.current = 0;
        if (!stopMeterRef.current && activeRef.current && mountedRef.current) {
          stopMeterRef.current = startMicIntensityMeter((lvl) => {
            if (mountedRef.current) {
              setVoiceLevel(lvl);
            }
          });
        }
      },
      onInterim: (text) => {
        consecutiveErrorsRef.current = 0;
        setTranscript(text);
        if (!mutedRef.current && text.trim().length > 0) {
          playWritingScratchSound();
        }
        setVoiceLevel((prev) => Math.max(prev, 0.45));
        if (pulseTimerRef.current !== null) {
          window.clearTimeout(pulseTimerRef.current);
        }
        pulseTimerRef.current = window.setTimeout(() => {
          if (mountedRef.current && phaseRef.current === "listening") {
            setVoiceLevel((prev) => (prev > 0.4 ? 0.16 : prev));
          }
        }, 380);
      },
      onFinal: (text) => {
        consecutiveErrorsRef.current = 0;
        const spokenText = text.trim();
        setTranscript(spokenText);

        if (!spokenText || !activeRef.current || !mountedRef.current) {
          setTranscript("");
          scheduleContinuousRestart();
          return;
        }

        const cmd = parseTodoVoiceCommand(spokenText);
        if (!cmd) {
          setTranscript("");
          scheduleContinuousRestart();
          return;
        }

        if (cmd.type === "stop_listening") {
          setTranscript("");
          setMessage("Your list session has ended. Tap Start live voice anytime to continue.");
          speakShort("All right. Your list session is finished. You can start again whenever you're ready.", false);
          activeRef.current = false;
          clearRestartTimer();
          service.stopListening();
          return;
        }

        if (cmd.type === "start_list") {
          setTranscript("");
          activeRef.current = true;
          const reply = "Of course! I'm listening. Tell me what you need to get done.";
          setMessage(reply);
          speakShort(reply, true);
          return;
        }

        if (cmd.type === "chat") {
          setTranscript("");
          setMessage(cmd.reply);
          speakShort(cmd.reply, true);
          return;
        }

        if (cmd.type === "read_summary") {
          setTranscript("");
          callbacksRef.current.onSelectView(
            cmd.scope === "completed_today" ? "completed" : cmd.scope === "all" ? "all" : "today",
          );
          const summary = callbacksRef.current.onReadSummary(cmd.scope);
          setMessage(summary);
          speakShort(summary, true);
          return;
        }

        if (cmd.type === "route") {
          setTranscript("");
          activeRef.current = false;
          clearRestartTimer();
          stopMeter();
          service.stopListening();
          if (cmd.action.spokenConfirmation && !mutedRef.current) {
            service.speak(cmd.action.spokenConfirmation, resolveVoiceLocale("en"), undefined, {
              rate: 1.16,
            });
          }
          callbacksRef.current.onRouteCommand?.(cmd.action);
          return;
        }

        if (cmd.type === "notepad_style") {
          setTranscript("");
          const reply =
            callbacksRef.current.onCustomizeNotepad(cmd.prompt) ??
            "Updated your notepad style.";
          setMessage(reply);
          speakShort(reply, true);
          return;
        }

        if (cmd.type === "view") {
          setTranscript("");
          callbacksRef.current.onSelectView(cmd.view);
          const reply = `Showing ${cmd.view} tasks.`;
          setMessage(reply);
          speakShort(reply, true);
          return;
        }

        if (cmd.type === "edit") {
          setTranscript("");
          void callbacksRef.current
            .onEditTask(cmd.targetQuery, cmd.newTitle)
            .then((updated) => {
              if (!mountedRef.current) return;
              const reply = updated
                ? `Updated to ${updated}.`
                : `Couldn't find ${cmd.targetQuery} on your list.`;
              setMessage(reply);
              speakShort(reply, true);
            });
          return;
        }

        if (cmd.type === "delete") {
          setTranscript("");
          void callbacksRef.current.onDeleteTask(cmd.query).then((deleted) => {
            if (!mountedRef.current) return;
            const reply = deleted
              ? `Removed ${deleted}.`
              : `Couldn't find ${cmd.query} on your list.`;
            setMessage(reply);
            speakShort(reply, true);
          });
          return;
        }

        if (cmd.type === "uncomplete") {
          setTranscript("");
          void callbacksRef.current
            .onUncompleteByTitle(cmd.query)
            .then((reopened) => {
              if (!mountedRef.current) return;
              const reply = reopened
                ? `Unchecked ${reopened}.`
                : `Couldn't find ${cmd.query} on your list.`;
              setMessage(reply);
              speakShort(reply, true);
            });
          return;
        }

        if (cmd.type === "complete") {
          setTranscript("");
          void callbacksRef.current
            .onCompleteByTitle(cmd.query)
            .then((matched) => {
              if (!mountedRef.current) return;
              const reply = matched
                ? `Checked off ${matched}.`
                : `Couldn't find ${cmd.query} on your list.`;
              setMessage(reply);
              speakShort(reply, true);
            });
          return;
        }

        stopMeter();
        updatePhase("saving");
        void callbacksRef.current.onQuickAddTasks(cmd.items).then((addedTitles) => {
          if (!mountedRef.current) return;
          setTranscript("");
          if (addedTitles.length === 0) {
            scheduleContinuousRestart();
            return;
          }
          const reply =
            addedTitles.length === 1
              ? `Added ${addedTitles[0]}.`
              : `Added ${addedTitles.length} tasks: ${addedTitles.join(", ")}.`;
          setMessage(reply);
          speakShort(reply, true);
        });
      },
      onError: (voiceError) => {
        const isTransient = voiceError.code === "no-speech" || voiceError.code === "aborted";
        consecutiveErrorsRef.current += 1;
        if (
          isTransient &&
          consecutiveErrorsRef.current < 3 &&
          activeRef.current &&
          mountedRef.current
        ) {
          scheduleContinuousRestart();
          return;
        }
        stopMeter();
        setError(getVoiceErrorMessage(voiceError));
        activeRef.current = false;
        clearRestartTimer();
        updatePhase("idle");
      },
      onEnd: () => {
        if (activeRef.current && !isSpeakingRef.current && mountedRef.current) {
          scheduleContinuousRestart();
        } else if (!activeRef.current) {
          stopMeter();
          updatePhase("idle");
        }
      },
    });

    if (!started) {
      stopMeter();
      updatePhase("idle");
    }
  }, [
    clearRestartTimer,
    scheduleContinuousRestart,
    service,
    speakShort,
    stopMeter,
    stopVoice,
    updatePhase,
  ]);

  listenRef.current = listen;

  const startVoice = useCallback(() => {
    markUserTapped();
    consecutiveErrorsRef.current = 0;
    setError("");
    activeRef.current = true;
    isSpeakingRef.current = false;
    service.stopSpeaking();
    listenRef.current();
  }, [service]);

  useEffect(() => {
    mountedRef.current = true;
    const first = userName?.trim().split(/\s+/)[0] || null;
    const greeting = pickAgentGreeting("todo", first, "Ticksy", "en", greetingSeed);
    setMessage(greeting);

    activeRef.current = true;
    if (hasUserTapped()) {
      speakShort(greeting, true);
    } else {
      listenRef.current();
      const onFirstTap = () => {
        markUserTapped();
        window.removeEventListener("pointerdown", onFirstTap, true);
      };
      window.addEventListener("pointerdown", onFirstTap, {
        capture: true,
        once: true,
      });
    }

    return () => {
      mountedRef.current = false;
      activeRef.current = false;
      isSpeakingRef.current = false;
      clearRestartTimer();
      stopMeter();
      service.stopListening();
      service.stopSpeaking();
      updatePhase("idle");
    };
  }, [
    clearRestartTimer,
    greetingSeed,
    service,
    speakShort,
    stopMeter,
    updatePhase,
    userName,
  ]);

  const livePreviewItems = useMemo(
    () => extractShortChecklistItems(transcript),
    [transcript],
  );

  return {
    phase,
    message,
    transcript,
    setTranscript,
    voiceLevel,
    livePreviewItems,
    error,
    isSpeaking,
    isMuted,
    isActive: phase !== "idle",
    startVoice,
    stopVoice,
    toggleMute,
  };
}
