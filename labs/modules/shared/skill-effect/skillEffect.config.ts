import { validPreset, validSpeed } from '../../../../core/skill-effect/actions.ts';
import type { LabConfig } from '@/labs/kit/config/LabConfig';

export type SkillEffectConfig = {
  enabled: boolean; defaultPresetId: string; audioEnabled: boolean; volume: number;
  panelEnabled: boolean; panelExpanded: boolean; clickToPlay: boolean;
  playbackSpeed: number; maxInstances: number; preload: string[];
};
const flag = (v: unknown) => typeof v === 'boolean';
export { validPreset, validSpeed };

export function registerSkillEffectConfig(config?: LabConfig): SkillEffectConfig {
  const fields = {
    clickToPlay: { defaultValue: false, valid: flag },
    panelEnabled: { defaultValue: true, valid: flag },
    panelExpanded: { defaultValue: false, valid: flag },
    enabled: { defaultValue: true, valid: flag },
    defaultPresetId: { defaultValue: '', valid: (v: unknown) => v === '' || validPreset(v) },
    audioEnabled: { defaultValue: true, valid: flag },
    volume: { defaultValue: 1, valid: (v: unknown) => typeof v === 'number' && v >= 0 && v <= 1 },
    playbackSpeed: { defaultValue: 1, valid: validSpeed },
    maxInstances: { defaultValue: 64, valid: (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v > 0 },
    preload: { defaultValue: [], valid: (v: unknown) => Array.isArray(v) && v.every(validPreset) },
  };
  return (config?.register('skill-effect', fields) ??
    Object.fromEntries(Object.entries(fields).map(([k, field]) => [k, field.defaultValue]))) as SkillEffectConfig;
}
