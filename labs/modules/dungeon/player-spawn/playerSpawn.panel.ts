import type { LabContext } from '../../../kit/labKit.types.ts';
import { createLabJson, createLabSwitch } from '@/labs/kit';

export function createPlayerSpawnPanel(context: LabContext) {
  const panel = context.ui.addPanel('player-spawn', '玩家出生点');
  const toggle = createLabSwitch('显示玩家出生格 Debug 盒', false);
  const json = createLabJson();
  panel.content.append(toggle.row, json);
  return {
    toggle, json,
  };
}
