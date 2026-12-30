import type { LabContext } from '../../../kit/labKit.types.ts';
import { DEFAULT_CAMERA_DEAD_ZONE } from '@/core/dungeon-view/dungeonCameraDeadZone.ts';
import { type DungeonPlayerCameraProjectionSettings } from '../dungeon-player-camera/dungeonPlayerCamera.projection';
import { createLabField, createLabJson, createLabStatus, createLabSwitch } from '@/labs/kit';

export const DEFAULT_OVERHEAD_DISTANCE = 240;
export const DEFAULT_OVERHEAD_FOLLOW_RESPONSE = 50;
const createNumberInput = (value: number, min: number, max: number, step: number): HTMLInputElement => {
  const input = document.createElement('input');
  input.type = 'number';
  input.value = String(value);
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  return input;
};
const createModeSelect = (): HTMLSelectElement => {
  const select = document.createElement('select');
  select.append(
    new Option('DRPG 第一人称', 'first-person'),
    new Option('第三人称俯视', 'overhead'),
  );
  return select;
};

export function createDungeonFirstPersonCameraPanel(context: LabContext) {
  const panel = context.ui.addPanel('dungeon-player-camera', 'Dungeon 玩家相机');
  const enabledToggle = createLabSwitch('绑定相机到玩家', true);
  const modeSelect = createModeSelect();
  const switchModeButton = document.createElement('button');
  switchModeButton.type = 'button';
  switchModeButton.textContent = '切换视角（V）';
  const keyboardToggle = createLabSwitch('启用 V 键切换视角', true);
  const keyboardInterceptToggle = createLabSwitch('处理后拦截低优先级输入', true);
  const keyboardPreventDefaultToggle = createLabSwitch('阻止浏览器默认行为', true);
  const keyboardPriorityInput = createNumberInput(90, -1000, 1000, 1);
  const keyboardOwnershipStatus = createLabStatus('V 键消费者尚未注册。');
  const eyeHeightInput = createNumberInput(1.65, 0.1, 10, 0.05);
  const pitchInput = createNumberInput(0, -85, 85, 1);
  const freeLookToggle = createLabSwitch('启用拖拽自由观察', true);
  const horizontalLimitInput = createNumberInput(60, 0, 180, 1);
  const lookUpLimitInput = createNumberInput(60, 0, 85, 1);
  const lookDownLimitInput = createNumberInput(45, 0, 85, 1);
  const sensitivityInput = createNumberInput(1, 0.1, 3, 0.1);
  const smoothingInput = createNumberInput(18, 0, 60, 1);
  const autoRecenterToggle = createLabSwitch('松开拖拽后自动回正', true);
  const recenterDurationInput = createNumberInput(0.3, 0, 3, 0.05);
  const recenterActions = document.createElement('div');
  recenterActions.className = 'lab-module-actions';
  const smoothRecenterButton = document.createElement('button');
  smoothRecenterButton.type = 'button';
  smoothRecenterButton.textContent = '平滑回正';
  const immediateRecenterButton = document.createElement('button');
  immediateRecenterButton.type = 'button';
  immediateRecenterButton.textContent = '立即回正';
  recenterActions.append(smoothRecenterButton, immediateRecenterButton);
  const overheadDistanceInput = createNumberInput(DEFAULT_OVERHEAD_DISTANCE, 4, 300, 1);
  overheadDistanceInput.dataset.playerCamera = 'overheadDistance';
  const overheadPitchInput = createNumberInput(55, 15, 85, 1);
  const overheadYawInput = createNumberInput(0, -180, 180, 1);
  const overheadTargetHeightInput = createNumberInput(0.8, -10, 20, 0.1);
  const overheadFollowInput = createNumberInput(DEFAULT_OVERHEAD_FOLLOW_RESPONSE, 0, 60, 1);
  const deadZone = { ...DEFAULT_CAMERA_DEAD_ZONE };
  const deadZoneToggle = createLabSwitch('启用俯视跟随区域', deadZone.enabled);
  const deadZoneWidthInput = createNumberInput(deadZone.width, 0, 1000, 0.5);
  const deadZoneDepthInput = createNumberInput(deadZone.depth, 0, 1000, 0.5);
  const deadZoneDebugToggle = createLabSwitch('显示跟随区域 Debug', deadZone.debug);
  const projectionSettings: DungeonPlayerCameraProjectionSettings = { projection: 'perspective', orthographicSize: null };

  const projectionSelect = document.createElement('select');
  projectionSelect.dataset.playerCamera = 'projection';
  projectionSelect.append(new Option('透视', 'perspective'), new Option('正交', 'orthographic'));
  const orthographicSizeInput = createNumberInput(context.cameraController.state.orthographicSize,
    context.cameraController.state.orthographicMinSize, context.cameraController.state.orthographicMaxSize, 0.1);
  orthographicSizeInput.dataset.playerCamera = 'orthographicSize';
  orthographicSizeInput.value = '';
  orthographicSizeInput.placeholder = '首次切换时匹配当前构图';
  const status = createLabStatus('等待 Dungeon Runtime。');
  const externalViewNote = createLabStatus('');
  const debug = createLabJson();
  panel.content.append(
    enabledToggle.row,
    createLabField('当前玩家视角', modeSelect),
    switchModeButton,
    keyboardToggle.row,
    createLabField('V 键输入优先级', keyboardPriorityInput),
    keyboardInterceptToggle.row,
    keyboardPreventDefaultToggle.row,
    keyboardOwnershipStatus,
    createLabField('玩家脚底以上眼高（世界单位）', eyeHeightInput),
    createLabField('基础俯仰角（度）', pitchInput),
    freeLookToggle.row,
    createLabField('水平观察范围（±度）', horizontalLimitInput),
    createLabField('向上观察范围（度）', lookUpLimitInput),
    createLabField('向下观察范围（度）', lookDownLimitInput),
    createLabField('拖拽灵敏度倍率', sensitivityInput),
    createLabField('观察平滑响应（1/秒，0=立即）', smoothingInput),
    autoRecenterToggle.row,
    createLabField('回正耗时（秒）', recenterDurationInput),
    recenterActions,
    createLabField('俯视投影（第一人称固定透视）', projectionSelect),
    createLabField('正交垂直可见半范围（世界单位）', orthographicSizeInput),
    createLabField('俯视镜头距离（世界单位；正交缩放由可见范围控制）', overheadDistanceInput),
    createLabField('俯视仰角（度）', overheadPitchInput),
    createLabField('俯视水平朝向（度，0=北朝上）', overheadYawInput),
    createLabField('俯视目标高度', overheadTargetHeightInput),
    createLabField('俯视跟随响应（0=立即）', overheadFollowInput),
    deadZoneToggle.row,
    createLabField('跟随区域宽度 X（世界单位）', deadZoneWidthInput),
    createLabField('跟随区域深度 Z（世界单位）', deadZoneDepthInput),
    deadZoneDebugToggle.row,
    status,
    externalViewNote,
    debug,
  );
  return {
    modeSelect, deadZone, enabledToggle, projectionSelect, orthographicSizeInput,
    overheadPitchInput, overheadYawInput, externalViewNote, projectionSettings, overheadDistanceInput,
    eyeHeightInput, pitchInput, recenterDurationInput, autoRecenterToggle, status,
    freeLookToggle, sensitivityInput, horizontalLimitInput, lookUpLimitInput, lookDownLimitInput,
    overheadTargetHeightInput, overheadFollowInput, panel, debug, deadZoneToggle,
    deadZoneDebugToggle, deadZoneWidthInput, deadZoneDepthInput, switchModeButton, smoothRecenterButton,
    immediateRecenterButton, keyboardToggle, keyboardPriorityInput, keyboardInterceptToggle, keyboardPreventDefaultToggle,
    keyboardOwnershipStatus, smoothingInput,
  };
}
