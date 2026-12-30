import type { LabContext } from '../../../kit/labKit.types.ts';
import { DungeonRuntimeAssembly } from '@/core/dungeon-runtime/dungeonRuntimeAssembly';
import { createLabField, createLabJson, createLabStatus } from '@/labs/kit';

export function createDungeonMapLoaderPanel(context: LabContext, assembly: DungeonRuntimeAssembly) {
  const panel = context.ui.addPanel('dungeon-map-loader', '当前地图');
  const sessionStatus = createLabJson('');
  const refreshSessionStatus = () => { sessionStatus.textContent = JSON.stringify(assembly.inspect(), null, 2); };
  const offSessionStatus = assembly.subscribe(refreshSessionStatus);
  refreshSessionStatus();
  panel.content.append(createLabField('Session 准备顺序与状态', sessionStatus));
  const mapKey = document.createElement('input');
  mapKey.readOnly = true;
  const sceneKey = document.createElement('input');
  sceneKey.readOnly = true;
  const json = createLabJson('尚未加载地图。');
  const deltaRefreshButton = document.createElement('button');
  deltaRefreshButton.type = 'button';
  deltaRefreshButton.textContent = '结算并刷新当前地图 Delta';
  const deltaJson = createLabJson('尚无地图 Delta。');
  const status = createLabStatus('等待地图装载……');
  const reloadMapButton = document.createElement('button');
  reloadMapButton.type = 'button';
  reloadMapButton.textContent = '重新加载当前地图';
  reloadMapButton.title = '重新读取地图与场景预设，保留当前 Lab 页面';
  reloadMapButton.dataset.labReloadMap = '';
  reloadMapButton.disabled = true;
  const removeReloadMapButton = context.ui.addHeaderAction(reloadMapButton);
  const actionStatus = createLabStatus('');
  const actionDetails = createLabJson(''); actionDetails.hidden = true;
  const reloadActions = document.createElement('button');
  reloadActions.type = 'button'; reloadActions.textContent = '重新加载当前地图'; reloadActions.hidden = true;

  panel.content.append(
    createLabField('地图预设', mapKey),
    createLabField('场景预设', sceneKey),
    json,
    createLabField('地图结构差分', deltaRefreshButton),
    deltaJson,
    status,
    actionStatus, reloadActions, actionDetails,
  );
  return {
    actionStatus, actionDetails, reloadActions, deltaJson, reloadMapButton,
    mapKey, sceneKey, json, status, removeReloadMapButton,
    deltaRefreshButton, offSessionStatus,
  };
}
