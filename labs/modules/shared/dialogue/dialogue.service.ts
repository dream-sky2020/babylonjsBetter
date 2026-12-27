import { createServiceToken } from '@/core/system-runtime/ServiceToken';
import type { DialoguePlayback } from '@/core/dialogue-runtime/DialogueSession';
import type { DialogueInputs } from '@/core/dialogue-map/dialogueInputs';
import type { ConcreteDialogueMapAction, DialogueActorAnchor, DialogueScalar, DialogueTomlInputAddAction } from '@/core/dialogue-map/dialogueMap.types';

import type { CalculationState, CalculationTrace } from '@/core/dialogue-map/dialogueRandom';
export type DialogueCheckpoint = { presetKey:string; nodeId:string; lineIndex:number; calculation:CalculationState };
export type DialogueManagerState = {
  calculation?: CalculationState;
  status: 'idle' | 'loading' | 'playing' | 'ended' | 'cancelled' | 'error';
  busy: boolean;
  error: string;
  waiting: boolean;
  allowsMovement: boolean;
  playback: DialoguePlayback | null;
};
export type DialogueMapContext = {
  loadId: number;
  execute(action: ConcreteDialogueMapAction, nodeId?: string): void | Promise<void>;
  readMemory(key: string, path: readonly string[]): DialogueScalar | undefined;
  readActorAnchor?(anchor: DialogueActorAnchor): { x: number; y: number } | undefined;
  addTomlInput?(action: DialogueTomlInputAddAction): string;
};
export type DialogueStartOptions = {
  seed?: number; worldSeed?: number; resume?: DialogueCheckpoint;
  calculation?: CalculationState; onCalculation?: (record:CalculationTrace)=>void;
  presetKey?: string; entryNodeId?: string; uiPresetKey?: string; inputs?: DialogueInputs; map?: DialogueMapContext };
export type DialogueManager = {
  checkpoint?(): DialogueCheckpoint | undefined;
  start(options?: DialogueStartOptions): Promise<void>;
  next(): boolean;
  choose(id: string): boolean;
  cancel(): boolean;
  inspect(): DialogueManagerState;
  subscribe(listener: () => void): () => void;
};
export const LAB_DIALOGUE = createServiceToken<DialogueManager>('lab.dialogue');
