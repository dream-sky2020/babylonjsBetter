import type { SkillEffectInstance, SkillEffectOrigin, SkillEffectRequest, SkillEffectResult,
  SkillEffectState, SkillEffectTransport } from './skillEffect.service.ts';
import type { Plan } from './skillEffect.runtime.ts';

export const testGroup = 'skill-effect.panel';
export type EffectRecord = {
  id: string; createdAt: number; endedAt?: number; origin: SkillEffectOrigin;
  request: Omit<SkillEffectRequest, 'inputs'>; inputs?: Record<string, unknown>;
  state?: SkillEffectState; result?: SkillEffectResult;
};
export type CapturedPlan = { inputs: Record<string, unknown>; build(): Plan };

export function effectSource(origin: SkillEffectOrigin) {
  if (origin.copyOf) return '调试副本';
  if (origin.panel) return '面板调试';
  if (origin.context?.dialogueNodeId) return '对话';
  if (origin.context?.mapPresetKey || origin.context?.ruleId) return '地图交互';
  return '其他调用';
}

export function effectPath(origin: SkillEffectOrigin) {
  const c = origin.context;
  return [c?.mapPresetKey, c?.entityName, c?.tileId, origin.source, c?.ruleId, c?.dialoguePresetKey,
    c?.dialogueNodeId !== origin.source ? c?.dialogueNodeId : undefined,
    origin.commandId, origin.copyOf && '复制自 ' + origin.copyOf].filter(Boolean).join(' → ');
}

// Keep value snapshots and plan factories only. Never retain a player, handle or WebGL resource.
export function createEffectLog(launch: (request: SkillEffectRequest, settings: SkillEffectTransport,
  plan: Plan, captured: CapturedPlan) => Promise<SkillEffectInstance>) {
  const active = new Map<string, EffectRecord>();
  const history = new Map<string, EffectRecord>();
  const plans = new Map<string, CapturedPlan>();
  const archived = new Set<string>();
  let recording = true;
  function drop(id: string) {
    history.delete(id);
    archived.delete(id);
    plans.delete(id);
  }
  function clear() {
    for (const id of history.keys()) drop(id);
  }
  return {
    active, history, clear,
    get recording() { return recording; },
    set recording(value: boolean) { recording = value; },
    start(id: string, request: EffectRecord['request'], origin: SkillEffectOrigin = {}) {
      active.set(id, { id, request, createdAt: Date.now(), origin: { ...origin, context: { ...origin.context } } });
    },
    prepared(id: string, seed: number, capture?: CapturedPlan) {
      const row = active.get(id);
      if (!row) return;
      row.request.seed = seed;
      if (capture) {
        row.inputs = capture.inputs;
        plans.set(id, capture);
      }
    },
    finish(state: SkillEffectState, result: SkillEffectResult) {
      const row = active.get(state.id);
      if (!row) return;
      active.delete(row.id);
      if (!recording) { plans.delete(row.id); return; }
      history.set(row.id, { ...row, state, result, endedAt: Date.now() });
      if (plans.has(row.id)) archived.add(row.id);
      if (archived.size > 8) {
        const oldest = archived.values().next().value!;
        plans.delete(oldest);
        archived.delete(oldest);
      }
      if (history.size > 50) drop(history.keys().next().value!);
    },
    canCopy: (id: string) => plans.has(id),
    async copy(id: string, paused = true) {
      const row = active.get(id) ?? history.get(id);
      const capture = plans.get(id);
      if (!row || !capture) throw Error('此记录没有可用的重播计划');
      return launch({ ...row.request, group: testGroup }, { paused, snapshotInputs: true,
        origin: { ...row.origin, copyOf: id, panel: true, waitForCompletion: false } }, capture.build(), capture);
    },
    dispose() { active.clear(); clear(); plans.clear(); },
  };
}
export type EffectLog = ReturnType<typeof createEffectLog>;
