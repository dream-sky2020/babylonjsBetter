import type { LabContext } from '../../../kit/labKit.types.ts';
import { createMonsterPanel } from '../monsterModuleUi';

export function createMonsterMovementPanel(context: LabContext) {
  const panel = createMonsterPanel(context, 'monster-movement', '怪物移动表现');
  const preset = panel.select('移动预设', 'movement'), row = panel.number('目标行', 'move-row', 0, 100, 1), column = panel.number('目标列', 'move-column', 0, 31, 1);
  function bindActions(actions: { play: () => unknown; reset: () => unknown; reload: () => unknown }) {
    const play = panel.button('移动到目标行列', 'move', actions.play);
    panel.button('停止并恢复移动', 'move-reset', actions.reset);
    panel.button('重新读取移动预设', 'move-reload', actions.reload);
    return play;
  }
  return {
    bindActions,
    preset, row, column, panel,
  };
}
