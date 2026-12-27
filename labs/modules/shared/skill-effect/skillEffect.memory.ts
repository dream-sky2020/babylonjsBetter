import { defineLabMemoryType, defineLabSharedData, type LabMemoryScope } from '@/labs/kit/shared-memory/LabMemory';
import type { SkillEffectService, SkillEffectSnapshot } from './skillEffect.service';

type Summary = Omit<SkillEffectSnapshot, 'instances'>;
export const SKILL_EFFECT_RUNTIME = defineLabSharedData({
  key: 'skill-effect.runtime', label: '技能特效运行状态',
  type: defineLabMemoryType('SkillEffectRuntime', (value): value is Summary | null => {
    if (value === null) return true;
    if (!value || typeof value !== 'object') return false;
    const state = value as Summary;
    return typeof state.ready === 'boolean' && [state.activeCount, state.playingCount, state.pausedCount,
      state.loadingCount, state.cachedResourceCount].every(v => Number.isSafeInteger(v) && v >= 0) &&
      state.activeCount === state.playingCount + state.pausedCount + state.loadingCount &&
      [state.lastError, state.lastPlayedPresetId].every(v => v === null || typeof v === 'string');
  }),
  create: () => null,
  inspect: value => value,
});

export function publishSkillEffectState(memory: LabMemoryScope, service: SkillEffectService, summary: () => Summary) {
  const handle = memory.acquire(SKILL_EFFECT_RUNTIME);
  const publish = () => {
    handle.replace(Object.freeze(summary()));
  };
  publish();
  const unsubscribe = service.subscribe(publish);
  return () => { unsubscribe(); handle.replace(null); };
}
