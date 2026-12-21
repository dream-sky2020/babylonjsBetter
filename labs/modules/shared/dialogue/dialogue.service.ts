import { createServiceToken } from '@/core/system-runtime/ServiceToken';
import type { DialoguePlayback } from '@/core/dialogue-runtime/DialogueSession';
import type { DialogueInputs } from '@/core/dialogue-map/dialogueInputs';
import type { ConcreteDialogueMapAction, DialogueActorAnchor, DialogueScalar, DialogueTomlInputAddAction } from '@/core/dialogue-map/dialogueMap.types';

export type DialogueManagerState = {
  status: 'idle' | 'loading' | 'playing' | 'ended' | 'cancelled' | 'error';
  busy: boolean;
  error: string;
  waiting: boolean;
  allowsMovement: boolean;
  playback: DialoguePlayback | null;
};
export type DialogueMapContext = {
  loadId: number;
  execute(action: ConcreteDialogueMapAction): void | Promise<void>;
  readMemory(key: string, path: readonly string[]): DialogueScalar | undefined;
  readActorAnchor?(anchor: DialogueActorAnchor): { x: number; y: number } | undefined;
  addTomlInput?(action: DialogueTomlInputAddAction): string;
};
export type DialogueStartOptions = { presetKey?: string; entryNodeId?: string; uiPresetKey?: string; inputs?: DialogueInputs; map?: DialogueMapContext };
export type DialogueManager = {
  start(options?: DialogueStartOptions): Promise<void>;
  next(): boolean;
  choose(id: string): boolean;
  cancel(): boolean;
  inspect(): DialogueManagerState;
  subscribe(listener: () => void): () => void;
};
export const LAB_DIALOGUE = createServiceToken<DialogueManager>('lab.dialogue');
