/** Swappable voice module entry point consumed by UI components. */

import { BrowserVoiceService } from "./BrowserVoiceService.ts";
import type { VoiceService } from "./VoiceService.ts";

export { isMicrophoneSecureOrigin } from "./BrowserVoiceService.ts";
export * from "./languages.ts";
export * from "./micMeter.ts";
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

/**
 * Return the active VoiceService implementation.
 * Swap BrowserVoiceService here for Sarvam, Whisper, or Bhashini without touching UI code.
 */
export function getVoiceService(): VoiceService {
  if (!defaultVoiceService) {
    defaultVoiceService = new BrowserVoiceService();
  }
  return defaultVoiceService;
}
