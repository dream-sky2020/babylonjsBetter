import type { LabContext } from '../../../kit/labKit.types.ts';
import { createLabField, createLabJson, createLabStatus } from '@/labs/kit';

export function createDungeonRuntimeSaveSwitchPanel(context: LabContext) {
  const panel = context.ui.addPanel('dungeon-runtime-save-switch', '地牢运行时存档切换');
  const select = document.createElement('select');

  const load = document.createElement('button');
  load.type = 'button';
  load.textContent = '原子切换到所选地牢';
  const json = createLabJson('{}');
  const status = createLabStatus('等待地图加载器……');
  panel.content.append(createLabField('目标地牢', select), load, createLabField('已保存 dungeonSaveStates', json), status);
  return {
    json, select, status, load,
  };
}
