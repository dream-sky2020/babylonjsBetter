import type { LabContext } from '../../../kit/labKit.types.ts';
import { createLabField, createLabJson, createLabStatus, createLabSwitch } from '@/labs/kit';

export function createDungeonMovementPanel(context: LabContext) {
  const panel = context.ui.addPanel('dungeon-movement', '地牢移动仲裁');
  const toggle = createLabSwitch('显示移动目标格临时预留', false);
  const numberInput = (value: number, min?: number, max?: number) => {
    const input = document.createElement('input');
    input.type = 'number'; input.step = 'any'; input.value = String(value);
    if (min !== undefined) input.min = String(min);
    if (max !== undefined) input.max = String(max);
    return input;
  };
  const commitProgress = numberInput(0.5, 0, 1);
  const playerBasePriority = numberInput(1000);
  const progressWeight = numberInput(1, 0);
  const apply = document.createElement('button');
  apply.type = 'button'; apply.textContent = '应用到本次运行';
  const status = createLabStatus('尚未加载地图。');
  const summary = createLabJson('尚未加载地图。');
  panel.content.append(toggle.row,
    createLabField('移动提交进度（0–1）', commitProgress),
    createLabField('玩家基础优先级', playerBasePriority),
    createLabField('移动进度优先级权重', progressWeight), apply, status, summary);
  return {
    commitProgress, playerBasePriority, progressWeight, panel, summary,
    toggle, status, apply,
  };
}
