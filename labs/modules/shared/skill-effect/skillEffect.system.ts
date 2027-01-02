import { bindServiceActions } from '../../../kit/serviceActions';
import descriptions from './skillEffect.service-actions';
import { skillEffectActions } from './skillEffect.actions';
import type { LabModule } from '@/labs/kit/labKit.types';
import { publishSkillEffectState } from './skillEffect.memory';
import { stage } from '@/core/skill-effect/index.js';
import { createSkillEffectBackend } from './skillEffect.backend';
import { registerSkillEffectConfig } from './skillEffect.config';
import { createSkillEffectManager } from './skillEffect.runtime';
import { LAB_SKILL_EFFECT } from './skillEffect.service';

export const setupSkillEffectSystem: LabModule['setup'] = context => {
  const config = registerSkillEffectConfig(context.config);
  const runtime = createSkillEffectManager(config, createSkillEffectBackend(context, config), !!context.ui);
  const { service } = runtime;
  context.services.set(LAB_SKILL_EFFECT, service, bindServiceActions(descriptions, skillEffectActions(service)));
  const unpublish = publishSkillEffectState(context.memory, service, runtime.summary);
  const suspended = () => document.hidden || context.scheduler.isPaused || context.viewport.isBabylonRenderingPaused;
  const visibility = () => runtime.tick(0, suspended());
  document.addEventListener('visibilitychange', visibility);
  const unregister = context.scheduler.register({
    id: 'skill-effect-update', phase: 'presentation', order: 340, description: '推进技能特效时间轴',
    run: seconds => runtime.tick(seconds, suspended()),
  });
  // The host skips the entire presentation phase while a viewport layer hides Babylon.
  const unregisterGate = context.scheduler.register({
    id: 'skill-effect-suspend', phase: 'debug', order: 340, description: '视口挂起时同步暂停音效',
    enabled: () => context.viewport.isBabylonRenderingPaused, run: visibility,
  });
  const view = { width: 0, height: 0, x: 0, y: 0, zoom: 1 };
  const observer = context.scene.onAfterRenderObservable.add(() => {
    const width = context.engine.getRenderWidth(), height = context.engine.getRenderHeight();
    if (!width || !height) return;
    if (width !== view.width || height !== view.height) {
      view.width = width;
      view.height = height;
      view.zoom = Math.min(width / stage.width, height / stage.height);
    }
    runtime.draw(view);
  });
  let disposePanel: (() => void) | undefined;
  return {
    async start() {
      visibility();
      if (runtime.debug && runtime.benchmark && context.ui) {
        const { mountSkillEffectPanel } = await import('./skillEffect.panel');
        disposePanel = mountSkillEffectPanel(context, service, config, runtime.debug, runtime.benchmark, runtime.summary);
      }
      if (config.enabled) await Promise.all([...new Set(config.preload)].map(id => service.preload(id)));
    },
    dispose() {
      context.scene.onAfterRenderObservable.remove(observer);
      document.removeEventListener('visibilitychange', visibility);
      unregisterGate();
      unregister();
      disposePanel?.();
      unpublish();
      context.services.delete(LAB_SKILL_EFFECT);
      void runtime.dispose().catch(error => console.error('释放技能特效失败', error));
    },
  };
};
