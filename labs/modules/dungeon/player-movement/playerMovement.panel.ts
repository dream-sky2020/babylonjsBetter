import type { LabContext } from '../../../kit/labKit.types.ts';
import {
  type DungeonPlayerRelativeMovement,
  type DungeonPlayerMovementTimingMode,
  type DungeonPlayerTurn,
  type DungeonPlayerTurnTimingMode,
} from '@/core/dungeon-player-movement';
import type { DungeonMovementDirection } from '@/core/dungeon-movement';
import { createLabField, createLabJson, createLabStatus, createLabSwitch } from '@/labs/kit';

const createNumberInput = (value: number, min: number | undefined, step: number): HTMLInputElement => {
  const input = document.createElement('input');
  input.type = 'number';
  input.value = String(value);
  if (min !== undefined) input.min = String(min);
  input.step = String(step);
  return input;
};
const createModeSelect = <T extends string>(options: ReadonlyArray<readonly [T, string]>): HTMLSelectElement => {
  const select = document.createElement('select');
  select.replaceChildren(...options.map(([value, label]) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    return option;
  }));
  return select;
};

export function createPlayerMovementPanel(context: LabContext) {
  const panel = context.ui.addPanel('player-movement', '玩家移动');
  const boundsToggle = createLabSwitch('限制玩家不能移出地图', true);
  const obstacleToggle = createLabSwitch('限制玩家不能跨越障碍', true);
  const teleportToggle = createLabSwitch('瞬移（跳过逐帧过渡）');
  const debugMarkerToggle = createLabSwitch('显示玩家 Debug 模型', true);
  const keyboardToggle = createLabSwitch('启用玩家键盘输入', true);
  const continuousMovementToggle = createLabSwitch('按住方向连续移动', true);
  const eightWayToggle = createLabSwitch('启用玩家八方向移动', false);
  const continuousHoldMultiplierInput = createNumberInput(0.8, 0, 0.05);
  const continuousHoldOffsetInput = createNumberInput(0, undefined, 0.05);
  const keyboardInterceptToggle = createLabSwitch('处理后拦截低优先级输入', true);
  const keyboardPreventDefaultToggle = createLabSwitch('阻止浏览器默认行为', true);
  const keyboardPriorityInput = createNumberInput(75, undefined, 1);
  const keyboardOwnershipStatus = createLabStatus('键盘消费者尚未注册。');
  const movementTimingSelect = createModeSelect<DungeonPlayerMovementTimingMode>([
    ['world-units-per-second', '每秒移动多少世界单位'],
    ['seconds-per-tile', '移动一格需要多少秒'],
  ]);
  const movementTimingInput = createNumberInput(60, 0.01, 0.1);
  const pushStrategySelect = createModeSelect<'map' | 'top-only' | 'all'>([
    ['map', '使用实体配置'], ['top-only', '强制 A · 只推最上层'], ['all', '强制 B · 整组推动'],
  ]);
  const swapDurationInput = createNumberInput(0, 0, .01);
  const swapSidestepToggle = createLabSwitch('换位时轻微错身', true);
  const swapIgnorePresentationDistanceToggle = createLabSwitch('换位计时忽略错身距离（仅影响世界速度模式耗时）', false);
  const turnTimingSelect = createModeSelect<DungeonPlayerTurnTimingMode>([
    ['radians-per-second', '每秒转动多少度'],
    ['seconds-per-turn', '每次转向需要多少秒'],
  ]);
  const turnTimingInput = createNumberInput(360, 0.01, 0.1);
  const controls = document.createElement('div');
  controls.className = 'lab-movement-grid';
  const directions: ReadonlyArray<readonly [DungeonMovementDirection, string]> = [
    ['north-east', '↖ 东北'], ['north', '↑ 北'], ['north-west', '↗ 西北'],
    ['east', '← 东'], ['west', '→ 西'],
    ['south-east', '↙ 东南'], ['south', '↓ 南'], ['south-west', '↘ 西南'],
  ];
  directions.forEach(([direction, label]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.move = direction;
    button.textContent = label;
    controls.append(button);
  });
  const relativeControls = document.createElement('div');
  relativeControls.className = 'lab-relative-movement-grid';
  const relativeMovements: ReadonlyArray<readonly [DungeonPlayerRelativeMovement, string]> = [
    ['forward', '↑ 前进'], ['left', '← 向左'], ['backward', '↓ 后退'], ['right', '→ 向右'],
  ];
  relativeMovements.forEach(([movement, label]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.relativeMove = movement;
    button.textContent = label;
    relativeControls.append(button);
  });
  const turnControls = document.createElement('div');
  turnControls.className = 'lab-turn-grid';
  const turns: ReadonlyArray<readonly [DungeonPlayerTurn, string]> = [
    ['left', '↶ 左转'], ['back', '↺ 后转'], ['right', '↷ 右转'],
  ];
  turns.forEach(([turn, label]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.turn = turn;
    button.textContent = label;
    turnControls.append(button);
  });
  const teleportPositionControls = document.createElement('div');
  teleportPositionControls.className = 'lab-player-movement-teleport';
  const teleportXInput = createNumberInput(0, 0, 1);
  const teleportYInput = createNumberInput(0, 0, 1);
  teleportXInput.placeholder = 'X';
  teleportXInput.setAttribute('aria-label', '目标格 X');
  teleportYInput.placeholder = 'Y';
  teleportYInput.setAttribute('aria-label', '目标格 Y');
  const teleportPositionButton = document.createElement('button');
  teleportPositionButton.type = 'button';
  teleportPositionButton.textContent = '瞬移到指定位置';
  teleportPositionControls.append(teleportXInput, teleportYInput, teleportPositionButton);
  const status = createLabStatus('尚未创建 DungeonRuntime。');
  const runtimeJson = createLabJson();
  const movementTimingField = createLabField('移动速度（世界单位/秒）', movementTimingInput);
  const turnTimingField = createLabField('转向速度（度/秒）', turnTimingInput);
  const movementTimingValues: Record<DungeonPlayerMovementTimingMode, string> = {
    'world-units-per-second': '6',
    'seconds-per-tile': '1',
  };
  const turnTimingValues: Record<DungeonPlayerTurnTimingMode, string> = {
    'radians-per-second': '360',
    'seconds-per-turn': '0.25',
  };
  let activeMovementTimingMode: DungeonPlayerMovementTimingMode = 'world-units-per-second';
  let activeTurnTimingMode: DungeonPlayerTurnTimingMode = 'radians-per-second';
  const setFieldLabel = (field: HTMLLabelElement, label: string) => {
    const text = field.querySelector('span');
    if (text) text.textContent = label;
  };
  const syncTimingInputs = () => {
    activeMovementTimingMode = movementTimingSelect.value as DungeonPlayerMovementTimingMode;
    const movementByTile = activeMovementTimingMode === 'seconds-per-tile';
    movementTimingInput.value = movementTimingValues[activeMovementTimingMode];
    movementTimingInput.step = movementByTile ? '0.05' : '0.1';
    setFieldLabel(movementTimingField, movementByTile ? '每格移动耗时（秒）' : '移动速度（世界单位/秒）');
    activeTurnTimingMode = turnTimingSelect.value as DungeonPlayerTurnTimingMode;
    const turnByAction = activeTurnTimingMode === 'seconds-per-turn';
    turnTimingInput.value = turnTimingValues[activeTurnTimingMode];
    turnTimingInput.step = turnByAction ? '0.05' : '15';
    setFieldLabel(turnTimingField, turnByAction ? '每次转向耗时（秒）' : '转向速度（度/秒）');
  };
  movementTimingInput.addEventListener('input', () => {
    movementTimingValues[activeMovementTimingMode] = movementTimingInput.value;
  });
  turnTimingInput.addEventListener('input', () => {
    turnTimingValues[activeTurnTimingMode] = turnTimingInput.value;
  });
  movementTimingSelect.addEventListener('change', syncTimingInputs);
  turnTimingSelect.addEventListener('change', syncTimingInputs);
  panel.content.append(
    boundsToggle.row,
    obstacleToggle.row,
    teleportToggle.row,
    debugMarkerToggle.row,
    keyboardToggle.row,
    continuousMovementToggle.row,
    eightWayToggle.row,
    createLabField('长按阈值倍率 X', continuousHoldMultiplierInput),
    createLabField('长按阈值偏移（秒）', continuousHoldOffsetInput),
    createLabField('键盘输入优先级', keyboardPriorityInput),
    keyboardInterceptToggle.row,
    keyboardPreventDefaultToggle.row,
    keyboardOwnershipStatus,
    createLabField('移动计时模式', movementTimingSelect),
    movementTimingField,
    createLabField('推动策略调试覆盖', pushStrategySelect),
    createLabField('换位最短耗时（秒，0 为自动）', swapDurationInput),
    swapSidestepToggle.row,
    swapIgnorePresentationDistanceToggle.row,
    createLabField('转向计时模式', turnTimingSelect),
    turnTimingField,
    createLabField('绝对方向移动', controls),
    createLabStatus('碰撞交互由目标的空间交互组件决定：阻挡、换位或推动，无需额外按键；空间不足时仍受阻。'),
    createLabField('相对当前朝向移动', relativeControls),
    createLabField('原地转向', turnControls),
    createLabField('指定格坐标（X / Y）', teleportPositionControls),
    status,
    runtimeJson,
  );
  const timing = { get activeMovementTimingMode() { return activeMovementTimingMode; }, get activeTurnTimingMode() { return activeTurnTimingMode; } };
  return {
    controls, status, eightWayToggle, panel, runtimeJson,
    debugMarkerToggle, turnControls, relativeControls, teleportPositionButton,
    teleportXInput, teleportYInput, keyboardOwnershipStatus, keyboardToggle, keyboardPriorityInput,
    keyboardInterceptToggle, keyboardPreventDefaultToggle, continuousMovementToggle, continuousHoldMultiplierInput, continuousHoldOffsetInput,
    movementTimingValues, movementTimingInput, turnTimingValues, turnTimingInput, boundsToggle,
    obstacleToggle, teleportToggle, movementTimingSelect, pushStrategySelect, swapDurationInput, swapSidestepToggle,
    swapIgnorePresentationDistanceToggle, turnTimingSelect, syncTimingInputs, timing,
  };
}
