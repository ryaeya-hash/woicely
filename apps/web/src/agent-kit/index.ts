/**
 * Locked Agent UI Kit.
 *
 * Every assistant route (/app/agents/:id) renders strictly through this kit.
 * Assistants may only configure colours and copy via manifest.json, and optionally
 * expose structured data inside the fixed Data tab slot.
 */

export {
  AgentChatView,
  AgentChatView as LockedAgentScreen,
  extractFirstName,
} from "../components/AgentChatView.tsx";
export { AgentDataSlot, hasAgentDataPanel } from "../components/AgentDataSlot.tsx";
export { ChatVoiceComposer } from "../components/ChatVoiceComposer.tsx";
export { ConfirmActionCard } from "../components/ConfirmActionCard.tsx";
export { Orb, type OrbState } from "../components/Orb.tsx";
export { VoiceMic, type VoiceMicProps, type VoiceMicState } from "../components/VoiceMic.tsx";
export {
  getAgentMicComponent,
  registerAgentMic,
  unregisterAgentMic,
} from "../agent-customizations/index.ts";
