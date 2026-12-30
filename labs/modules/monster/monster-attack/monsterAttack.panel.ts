import type { LabContext } from '../../../kit/labKit.types.ts';
import { createMonsterPanel } from '../monsterModuleUi';

export function createMonsterAttackPanel(context: LabContext) {
  const panel = createMonsterPanel(context, 'monster-attack', '怪物攻击表现');
  const preset = panel.select('攻击预设', 'attack'), x = panel.number('攻击方向 X', 'attack-x', -1000, 1000, .1), z = panel.number('攻击方向 Z', 'attack-z', -1000, 1000, .1);
  function bindActions(actions: { play: () => unknown; reset: () => unknown; reload: () => unknown }) {
    const play = panel.button('播放攻击', 'attack', actions.play);
    panel.button('停止并恢复攻击', 'attack-reset', actions.reset);
    panel.button('重新读取攻击预设', 'attack-reload', actions.reload);
    return play;
  }
  return {
    bindActions,
    preset, x, z, panel,
  };
}
