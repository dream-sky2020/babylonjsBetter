import type { LabContext } from '../../../kit/labKit.types.ts';
import { createLabField, createLabStatus, createLabSwitch } from '@/labs/kit';

export function createDungeonGridPanel(context: LabContext) {
  // 沿用已发布面板 ID，保留用户已有的折叠布局偏好。
  const panel = context.ui.addPanel('dungeon-grid-debug', '地牢格子');
  const toggle = createLabSwitch('显示全部格子 Debug', false);
  const mode = document.createElement('select');
  mode.append(new Option('3D 盒', 'box'), new Option('2D 格面轮廓', 'flat'));
  const x = document.createElement('input');
  const y = document.createElement('input');
  for (const input of [x, y]) { input.type = 'number'; input.min = '0'; input.step = '1'; input.value = '0'; }
  const info = createLabStatus('尚未加载地图。');
  panel.content.append(toggle.row, createLabField('Debug 显示方式', mode),
    createLabField('查看格子 X', x), createLabField('查看格子 Y', y), info);
  return {
    info, x, y, toggle, mode,
    panel,
  };
}
