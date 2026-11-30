import type { ComponentType } from "react";
import type { VoiceMicProps } from "../components/VoiceMic.tsx";
import { NestaMic } from "./NestaMic.tsx";

/**
 * Registry mapping agent ids to custom React microphone UI components.
 *
 * Teammates can replace the default VoiceMic animations, icon, shape, or rings
 * for their assistant by registering a component implementing VoiceMicProps.
 */
const customMicRegistry = new Map<string, ComponentType<VoiceMicProps>>([
  ["nesta", NestaMic],
]);

export function registerAgentMic(
  agentId: string,
  component: ComponentType<VoiceMicProps>,
): void {
  customMicRegistry.set(agentId, component);
}

export function unregisterAgentMic(agentId: string): void {
  customMicRegistry.delete(agentId);
}

export function getAgentMicComponent(
  agentId?: string,
): ComponentType<VoiceMicProps> | null {
  if (!agentId) {
    return null;
  }
  return customMicRegistry.get(agentId) ?? null;
}
