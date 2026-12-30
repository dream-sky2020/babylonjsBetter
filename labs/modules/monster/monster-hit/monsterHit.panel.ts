import type { LabContext } from '../../../kit/labKit.types.ts';
import { createMonsterPanel } from '../monsterModuleUi';

export function createMonsterHitPanel(context: LabContext) {
  const panel = createMonsterPanel(context, 'monster-hit', '怪物受击表现');
  const duration = panel.number('持续时间（毫秒）', 'hit-duration', 1, 60000, 10), amplitude = panel.number('抖动幅度', 'hit-amplitude', 0, 100, .01);
  const frequency = panel.number('抖动频率', 'hit-frequency', 0, 200, 1), strength = panel.number('叠加强度', 'hit-strength', 0, 1, .05);
  const color = panel.color('受击颜色', 'hit-color');
  function bindActions(actions: { play: () => unknown; reset: () => unknown }) {
    const play = panel.button('播放受击', 'hit', actions.play);
    panel.button('停止并恢复受击', 'hit-reset', actions.reset);
    return play;
  }
  return {
    bindActions,
    duration, amplitude, frequency, strength, color,
    panel,
  };
}
