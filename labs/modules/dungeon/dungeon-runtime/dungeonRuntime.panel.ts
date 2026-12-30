import type { LabContext } from '../../../kit/labKit.types.ts';
import { createLabField, createLabJson, createLabStatus } from '@/labs/kit';

const readonlyInput = () => {
  const input = document.createElement('input');
  input.readOnly = true;
  return input;
};

export function createDungeonRuntimePanel(context: LabContext) {
  const panel = context.ui.addPanel('dungeon-runtime', '当前地牢运行时');
  const mapId = readonlyInput();
  const position = readonlyInput();
  const facing = readonlyInput();
  const obstacles = readonlyInput();
  const json = createLabJson('尚未加载地图。');
  const status = createLabStatus('等待地图……');
  panel.content.append(
    createLabField('地图 ID', mapId),
    createLabField('玩家位置', position),
    createLabField('玩家朝向', facing),
    createLabField('阻碍状态', obstacles),
    json,
    status,
  );
  return {
    mapId, position, facing, obstacles, json,
    status, panel,
  };
}
