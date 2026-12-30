import type { LabContext } from '../../../kit/labKit.types.ts';
import { createLabJson, createLabStatus, createLabSwitch } from '@/labs/kit';

export function createDungeonTransitionPanel(context: LabContext, config: Readonly<Record<string, boolean>>) {
  const panel = context.ui.addPanel('dungeon-transition', '地牢地图传送');
  const enabledToggle = createLabSwitch('启用地图传送', config.enabled);
  const enterToggle = createLabSwitch('移动后触发 enter 出口', config.enter);
  const interactToggle = createLabSwitch('允许主动交互出口', config.interact);
  const moveAttemptToggle = createLabSwitch('受阻移动触发 move-attempt 出口', config['move-attempt']);
  const debugBoxesToggle = createLabSwitch('显示入口 / 出口 Debug 盒', config['debug-boxes']);
  const debugLegend = document.createElement('small');
  debugLegend.textContent = 'Debug：绿色=入口；粉/橙/紫=格子/单向边/公用边出口。AUTO=穿过；E=交互；PUSH=撞向阻挡边；ALL=三种均可。';
  debugLegend.style.lineHeight = '1.55';
  const interactButton = document.createElement('button');
  interactButton.type = 'button';
  interactButton.dataset.dungeonTransitionInteract = '';
  interactButton.textContent = '触发当前位置 / 前方交互出口';
  const status = createLabStatus('等待 Dungeon Runtime。');
  const debug = createLabJson();
  panel.content.append(
    enabledToggle.row,
    enterToggle.row,
    interactToggle.row,
    moveAttemptToggle.row,
    debugBoxesToggle.row,
    debugLegend,
    interactButton,
    status,
    debug,
  );
  return {
    interactButton, debug, status, debugBoxesToggle, enabledToggle,
    enterToggle, interactToggle, moveAttemptToggle, panel,
  };
}
