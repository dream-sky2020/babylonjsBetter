import type { LabContext } from '../../../kit/labKit.types.ts';
import { DUNGEON_EIGHT_WAY_MOVEMENT_DIRECTIONS } from '@/core/dungeon-movement';
import { createLabField, createLabJson, createLabStatus, createLabSwitch } from '@/labs/kit';

export function createDungeonTraversalPanel(context: LabContext) {
  const panel = context.ui.addPanel('dungeon-traversal', '地牢通行');
  const toggle = createLabSwitch('显示实占位与寻路预约', false);
  const actorSelect = document.createElement('select');
  const directionSelect = document.createElement('select');
  directionSelect.replaceChildren(...DUNGEON_EIGHT_WAY_MOVEMENT_DIRECTIONS.map(direction =>
    new Option(direction, direction)));
  const inspect = document.createElement('button');
  inspect.type = 'button';
  inspect.textContent = '检查下一格';
  const result = createLabStatus('选择 Actor 和方向，查看通行结果。');
  const summary = createLabJson('尚未加载地图。');
  panel.content.append(toggle.row, createLabField('Actor', actorSelect),
    createLabField('方向', directionSelect), inspect, result, summary);
  return {
    panel, summary, toggle, actorSelect, result,
    directionSelect, inspect,
  };
}
