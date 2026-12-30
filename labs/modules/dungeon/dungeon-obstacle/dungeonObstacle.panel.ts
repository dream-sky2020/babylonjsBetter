import type { LabContext } from '../../../kit/labKit.types.ts';
import { createLabJson, createLabSwitch } from '@/labs/kit';

export function createDungeonObstaclePanel(context: LabContext) {
  const panel = context.ui.addPanel('dungeon-obstacle', '地牢阻碍');
  const debugToggle = createLabSwitch('显示静态阻碍 Debug', false);
  const list = document.createElement('div');
  list.className = 'lab-obstacle-list';
  const json = createLabJson('尚未加载地图。');
  panel.content.append(debugToggle.row, list, json);
  return {
    debugToggle, list, json, panel,
  };
}
