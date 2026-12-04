/** Swappable voice module entry point consumed by UI components. */

import { BrowserVoiceService } from "./BrowserVoiceService.ts";
import { GeminiAudioVoiceService } from "./GeminiAudioVoiceService.ts";
import type { VoiceService } from "./VoiceService.ts";

export { isMicrophoneSecureOrigin } from "./BrowserVoiceService.ts";
export * from "./autoplayGate.ts";
export * from "./languages.ts";
export * from "./kannadaSpeech.ts";
export * from "./micMeter.ts";
export * from "./notepadSounds.ts";
export * from "./textCleanup.ts";
export type {
  VoiceDebugEvent,
  VoiceError,
  VoiceErrorCode,
  VoiceInfo,
  VoiceListenCallbacks,
  VoiceService,
  VoiceSpeakCallbacks,
  VoiceSpeakOptions,
} from "./VoiceService.ts";

let defaultVoiceService: VoiceService | null = null;
const agentVoiceFactories = new Map<string, () => VoiceService>([
  ["notebloom", () => new GeminiAudioVoiceService()],
]);
const agentVoiceInstances = new Map<string, VoiceService>();

/**
 * Return the active global VoiceService implementation.
 * Swap BrowserVoiceService here for Sarvam, Whisper, or Bhashini without touching UI code.
 */
export function getVoiceService(): VoiceService {
  if (!defaultVoiceService) {
    defaultVoiceService = new BrowserVoiceService();
  }
  return defaultVoiceService;
}

/**
 * Register a custom VoiceService implementation (e.g. Sarvam, Whisper, Bhashini)
 * for a specific agent id so teammates can customize STT/TTS behaviour per agent.
 */
export function registerAgentVoiceService(
  agentId: string,
  factory: () => VoiceService,
): void {
  agentVoiceFactories.set(agentId, factory);
  agentVoiceInstances.delete(agentId);
}

/** Remove a per-agent custom VoiceService registration (primarily for tests). */
export function unregisterAgentVoiceService(agentId: string): void {
  agentVoiceFactories.delete(agentId);
  agentVoiceInstances.delete(agentId);
}

/**
 * Return the VoiceService registered for a given agent id,
 * or fall back to the shared BrowserVoiceService.
 */
export function getVoiceServiceForAgent(agentId?: string): VoiceService {
  if (agentId && agentVoiceFactories.has(agentId)) {
    let instance = agentVoiceInstances.get(agentId);
    if (!instance) {
      const factory = agentVoiceFactories.get(agentId)!;
      instance = factory();
      agentVoiceInstances.set(agentId, instance);
    }
    return instance;
  }
  return getVoiceService();
}
