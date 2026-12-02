import { Orb, type OrbState } from "./Orb";

export type RecorderMode = "idle" | "recording" | "paused";

interface NoteBloomRecorderProps {
  active: boolean;
  listening: boolean;
  speaking: boolean;
  writing: boolean;
  userName?: string | null;
  agentReply: string;
  voiceLevel: number;
  orbState: OrbState;
  muted: boolean;
  interimTranscript: string;
  onStartVoice: () => void;
  onStopVoice: () => void;
  onToggleMute: () => void;
  onOpenCommandsInfo: () => void;
}

/**
 * Ticksy-matched live always-on voice agent panel for NoteBloom:
 * Clearly displays Speaking... / Live listening (always on) / Writing on notebook...
 * with Greeting, Live Transcript box, Stop/Start live voice & Mute voice & sound buttons.
 */
export function NoteBloomRecorder({
  active,
  listening,
  speaking,
  writing,
  userName,
  agentReply,
  voiceLevel,
  orbState,
  muted,
  interimTranscript,
  onStartVoice,
  onStopVoice,
  onToggleMute,
  onOpenCommandsInfo,
}: NoteBloomRecorderProps) {
  const isLive = active && (listening || speaking || writing);
  const activeAmplitude = isLive ? Math.max(0.24, voiceLevel) : 0.1;
  const fullName = userName?.trim() || "there";

  const liveBadgeLabel = speaking
    ? "Speaking..."
    : writing
      ? "Writing on notebook..."
      : active || listening
        ? "Live listening (always on)"
        : "Paused";

  const badgeTone = speaking
    ? "speaking"
    : active || listening
      ? "listening"
      : "idle";

  return (
    <section
      className={`nb2-voice-card ${badgeTone}`}
      aria-label="NoteBloom live voice assistant"
    >
      <div className="nb2-voice-hero">
        <Orb size="md" state={orbState} intensity={activeAmplitude} />

        <div className="nb2-voice-copy">
          <span className={`nb2-live-badge ${badgeTone}`}>
            <span className="nb2-live-dot" aria-hidden="true" />
            <span>{liveBadgeLabel}</span>
          </span>
          <h3 className="nb2-voice-hello">Hello, {fullName}!</h3>
          <p className="nb2-voice-reply">{agentReply}</p>
        </div>

        <div className="nb2-voice-actions">
          <button
            type="button"
            onClick={active ? onStopVoice : onStartVoice}
            className={`nb2-voice-primary-btn ${active ? "live" : ""}`}
          >
            {active ? "Stop live voice" : "Start live voice"}
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="nb2-voice-secondary-btn"
          >
            {muted ? "Unmute voice & sound" : "Mute voice & sound"}
          </button>

          <button
            type="button"
            onClick={onOpenCommandsInfo}
            className="nb2-voice-info-btn"
            aria-label="Voice commands reference"
            title="View voice dictation & editing commands"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className="h-3.5 w-3.5">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 16v-4M12 8h.01" />
            </svg>
            <span>Commands</span>
          </button>
        </div>
      </div>

      <div className="nb2-transcript-box">
        <span className="nb2-transcript-label">LIVE NOTEBOOK TRANSCRIPT</span>
        <p className={`nb2-transcript-text ${interimTranscript.trim() ? "hearing" : ""}`}>
          {interimTranscript.trim()
            ? interimTranscript.trim()
            : "Speak any note or command — e.g. \"comma\", \"exclamation\", \"delete\", or \"create folder Biology\""}
        </p>
      </div>
    </section>
  );
}
