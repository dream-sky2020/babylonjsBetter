import type { LabContext } from '../../../kit/labKit.types.ts';
import { createMonsterPanel } from '../monsterModuleUi';

export function createMonsterDeathPanel(context: LabContext) {
  const panel = createMonsterPanel(context, 'monster-death', '怪物死亡表现');
  const preset = panel.select('死亡预设', 'death');
  const dissolveSelect = panel.select('怪物消散预设', 'death-dissolve');
  function bindActions(actions: { play: () => unknown; reset: () => unknown; reload: () => unknown }) {
    const play = panel.button('播放死亡', 'death', actions.play);
    panel.button('停止并恢复死亡效果', 'death-reset', actions.reset);
    panel.button('重新读取死亡和消散预设', 'death-reload', actions.reload);
    return play;
  }
  return {
    bindActions,
    preset, dissolveSelect, panel,
  };
}
