import type { LabServiceCallOrigin } from '../../../kit/labServiceRegistry.ts';
import type { SkillEffectPreset } from '../../../../core/skill-effect/library';
import { createServiceToken } from '../../../../core/system-runtime/ServiceToken.ts';

export type SkillEffectRequest = {
  presetId?: string;
  inputs?: Record<string, unknown>;
  seed?: number;
  group?: string;
  speed?: number;
  x?: number;
  y?: number;
  scale?: number;
  rotation?: number;
  mirror?: boolean;
  muted?: boolean;
};
export type { SkillEffectPreset };
export type SkillEffectResult = { status: 'completed' | 'cancelled' } | { status: 'failed'; error: string };
export type SkillEffectState = Readonly<{
  id: string; presetId: string; group: string; x: number; y: number; frame: number; length: number; speed: number;
  status: 'loading' | 'playing' | 'paused' | SkillEffectResult['status'];
}>;
// Both endpoints are visible frames. The frame after end wraps to start.
export type SkillEffectRange = Readonly<{ start: number; end: number }>;
export type SkillEffectOrigin = LabServiceCallOrigin & {
  commandId?: string; waitForCompletion?: boolean; copyOf?: string; panel?: boolean; batch?: string;
};
export type SkillEffectTransport = { origin?: SkillEffectOrigin; paused?: boolean; frame?: number; range?: SkillEffectRange; snapshotInputs?: boolean };
export type SkillEffectInstance = {
  readonly id: string;
  readonly finished: Promise<SkillEffectResult>;
  inspect(): SkillEffectState;
  pause(): void;
  resume(): void;
  stop(): void;
  setSpeed(speed: number): void;
  seek(frame: number): void;
  setLoopRange(range?: SkillEffectRange): void;
  replay(options?: SkillEffectTransport): Promise<SkillEffectInstance>;
};
export type SkillEffectSnapshot = Readonly<{
  ready: boolean; activeCount: number; playingCount: number; pausedCount: number; loadingCount: number;
  cachedResourceCount: number; lastPlayedPresetId: string | null; lastError: string | null;
  instances: readonly SkillEffectState[];
}>;
export type SkillEffectInputs = Record<string, {
  type?: 'boolean' | 'number' | 'integer' | 'string' | 'toml' | 'json';
  default?: string | number | boolean;
  random?: string;
  ref?: boolean;
  key?: string;
  path?: string | string[];
}>;
export type SkillEffectService = {
  getInputs(id: string): Promise<SkillEffectInputs>;
  play(request?: SkillEffectRequest, options?: SkillEffectTransport): Promise<SkillEffectInstance>;
  preload(presetId: string): Promise<void>;
  getCatalog(refresh?: boolean): Promise<readonly SkillEffectPreset[]>;
  getInstance(id: string): SkillEffectInstance | undefined;
  stop(id: string): boolean;
  stopGroup(group: string): number;
  stopAll(): number;
  pauseAll(): void;
  resumeAll(): void;
  inspect(): SkillEffectSnapshot;
  subscribe(listener: () => void): () => void;
};
export const LAB_SKILL_EFFECT = createServiceToken<SkillEffectService>('lab.skill-effect');
