import type { LabContext } from '../../../kit/labKit.types.ts';
import { createLabField, createLabStatus } from '@/labs/kit';

export function createDungeonConfigPanel(context: LabContext) {
  const panel = context.ui.addPanel('dungeon-config', '地图与场景');
  const select = document.createElement('select');

  const loadButton = document.createElement('button');
  loadButton.type = 'button';
  loadButton.textContent = '切换地图';
  const status = createLabStatus('正在读取配置……');
  panel.content.append(createLabField('地图预设', select), loadButton, status);
  return {
    select, loadButton, status,
  };
}
