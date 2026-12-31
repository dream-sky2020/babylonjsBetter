import type { DungeonGridData } from '../dungeon-grid/dungeonGrid.memory';
import type { DungeonAgentState } from './dungeonAgent.memory';
import { normalizeDungeonAgentTilePointList, type DungeonAgentTilePoint, type DungeonAgentControllerParameter, type createDefaultDungeonAgentControllerRegistry } from '@/core/dungeon-agent';
import type { LabContext } from '../../../kit/labKit.types.ts';
import { type DungeonMovementDirection } from '@/core/dungeon-movement';
import { type DungeonAgentTurn } from '@/core/dungeon-agent';
import { createLabField, createLabJson, createLabStatus, createLabSwitch } from '@/labs/kit';

const createReadonlyInput = (): HTMLInputElement => {
  const input = document.createElement('input');
  input.readOnly = true;
  return input;
};
const createDurationInput = (): HTMLInputElement => {
  const input = document.createElement('input');
  input.type = 'number';
  input.min = '0';
  input.step = '0.05';
  input.value = '0.3';
  return input;
};

export function createDungeonAgentPanel(context: LabContext) {
  const panel = context.ui.addPanel('dungeon-agent', '可移动 Dungeon Agent');
  const debugToggle = createLabSwitch('显示 Agent Debug 模型', true);
  const controllerToggle = createLabSwitch('启用 Agent Controller', true);
  const chaseHint = document.createElement('p'); chaseHint.className = 'lab-hint';
  const selectedAgentSelect = document.createElement('select');
  selectedAgentSelect.setAttribute('aria-label', '选择 Agent');
  const interactButton = document.createElement('button');
  interactButton.type = 'button';
  interactButton.textContent = '与前方交互';
  interactButton.dataset.agentInteract = '';
  const positionInput = createReadonlyInput();
  const facingInput = createReadonlyInput();
  const movementModeSelect = document.createElement('select');
  movementModeSelect.replaceChildren(
    Object.assign(document.createElement('option'), { value: 'ground-four-way', textContent: '四方向' }),
    Object.assign(document.createElement('option'), { value: 'ground-eight-way', textContent: '八方向' }),
  );
  const controllerSelect = document.createElement('select');
  const controllerDescription = document.createElement('p');
  controllerDescription.className = 'lab-hint';
  const controllerParameters = document.createElement('div');
  controllerParameters.className = 'lab-agent-controller-parameters';
  const controllerSource = createReadonlyInput();
  const resetControllerButton = document.createElement('button');
  resetControllerButton.type = 'button';
  resetControllerButton.textContent = '恢复地图 Controller 配置';
  const factionInput = createReadonlyInput();
  const debugColorInput = document.createElement('input'); debugColorInput.type = 'color';
  debugColorInput.title = '本次运行覆盖；地图颜色可在地牢地图编辑器的行动控制器组件中设置。';
  const resetDebugColor = document.createElement('button'); resetDebugColor.type = 'button'; resetDebugColor.textContent = '恢复地图 / 策略颜色';
  const colorLegend = document.createElement('p'); colorLegend.className = 'lab-hint';
  colorLegend.textContent = '追踪策略：绿色 直接靠近、蓝色 沿墙绕行、红色 完整路径；手动颜色优先。';
  const metricsSummary = document.createElement('p'); metricsSummary.className = 'lab-hint';
  const resetMetrics = document.createElement('button'); resetMetrics.type = 'button'; resetMetrics.textContent = '清空 Agent 决策统计';
  const priorityInput = document.createElement('input');
  priorityInput.type = 'number';
  priorityInput.step = '1';
  priorityInput.title = '本次运行覆盖，不写回地图组件';
  const resetPriorityButton = document.createElement('button');
  resetPriorityButton.type = 'button';
  resetPriorityButton.textContent = '恢复地图优先级';
  const stackPriorityInput = document.createElement('input');
  stackPriorityInput.type = 'number';
  stackPriorityInput.step = '1';
  stackPriorityInput.title = '整数，越大越靠上。同值按实体 ID 排序。仅本次运行有效。';
  const resetStackPriorityButton = document.createElement('button');
  resetStackPriorityButton.type = 'button';
  resetStackPriorityButton.textContent = '恢复地图堆叠优先级';
  const durationInput = createDurationInput();
  const moveControls = document.createElement('div');
  moveControls.className = 'lab-movement-grid';
  const directions: ReadonlyArray<readonly [DungeonMovementDirection, string]> = [
    ['north-east', '↖ 东北'], ['north', '↑ 北'], ['north-west', '↗ 西北'],
    ['east', '← 东'], ['west', '→ 西'],
    ['south-east', '↙ 东南'], ['south', '↓ 南'], ['south-west', '↘ 西南'],
  ];
  directions.forEach(([direction, label]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.agentMove = direction;
    button.textContent = label;
    moveControls.append(button);
  });
  const turnControls = document.createElement('div');
  turnControls.className = 'lab-turn-grid';
  const turns: ReadonlyArray<readonly [DungeonAgentTurn, string]> = [
    ['left', '↶ 左转'], ['back', '↺ 后转'], ['right', '↷ 右转'],
  ];
  turns.forEach(([turn, label]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.agentTurn = turn;
    button.textContent = label;
    turnControls.append(button);
  });
  const status = createLabStatus('等待地图中的 dungeon-agent。');
  const runtimeJson = createLabJson();
  panel.content.append(
    debugToggle.row,
    controllerToggle.row,
    chaseHint,
    createLabField('选择 Agent', selectedAgentSelect),
    createLabField('Debug 颜色（本次运行）', debugColorInput), resetDebugColor, colorLegend,
    metricsSummary, resetMetrics,
    createLabField('当前格子', positionInput),
    createLabField('当前朝向', facingInput),
    createLabField('移动方向能力（本次运行）', movementModeSelect),
    createLabField('控制器', controllerSelect),
    controllerDescription,
    createLabField('配置来源', controllerSource),
    createLabField('Controller 参数（仅本次运行）', controllerParameters),
    resetControllerButton,
    createLabField('阵营', factionInput),
    createLabField('移动冲突优先级（本次运行）', priorityInput),
    resetPriorityButton,
    createLabField('堆叠优先级（越大越靠上，仅本次运行）', stackPriorityInput),
    resetStackPriorityButton,
    createLabField('移动 / 转向耗时（秒）', durationInput),
    createLabField('手动格步移动', moveControls),
    createLabField('手动原地转向', turnControls),
    interactButton,
    status,
    runtimeJson,
  );
  return {
    controllerSelect, debugToggle, selectedAgentSelect, controllerSource, status,
    controllerParameters, chaseHint, controllerToggle, panel, positionInput,
    facingInput, movementModeSelect, controllerDescription, factionInput, debugColorInput,
    metricsSummary, priorityInput, stackPriorityInput, resetStackPriorityButton, moveControls, interactButton, resetDebugColor,
    resetControllerButton, resetPriorityButton, runtimeJson, durationInput, turnControls,
    resetMetrics,
  };
}

type ControllerDefinition = ReturnType<ReturnType<typeof createDefaultDungeonAgentControllerRegistry>['get']>;

export function createAgentParameterPanel(
  controllerParameters: HTMLElement,
  status: HTMLElement,
  grid: () => DungeonGridData | null,
  tilePosition: (index: number) => { tileX: number; tileY: number },
  effectiveController: (agent: DungeonAgentState) => {
    config: { controllerId: string; parameters: Record<string, unknown> };
    definition: ControllerDefinition;
  },
  applyParameterValue: (agent: DungeonAgentState, parameter: DungeonAgentControllerParameter, value: unknown) => void,
  resetParameter: (agent: DungeonAgentState, parameter: DungeonAgentControllerParameter) => void,
) {
  type ParameterControl = Readonly<{
    element: HTMLElement;
    sync(value: unknown): void;
  }>;
  const parameterControls = new Map<string, ParameterControl>();
  let renderedParameterKey = '';

  const createTileListControl = (
    agent: DungeonAgentState,
    parameter: Extract<DungeonAgentControllerParameter, { type: 'tile-list' }>,
  ): ParameterControl => {
    const root = document.createElement('div');
    root.className = 'lab-agent-route-editor';
    const header = document.createElement('div');
    header.className = 'lab-agent-route-header';
    header.innerHTML = '<span>#</span><span>格子 X</span><span>格子 Y</span><span>操作</span>';
    const list = document.createElement('div');
    list.className = 'lab-agent-route-list';
    const addButton = document.createElement('button');
    addButton.type = 'button';
    addButton.textContent = '＋ 添加巡逻点';
    let points: DungeonAgentTilePoint[] = [];
    let signature = '';

    const commit = (next: readonly DungeonAgentTilePoint[]) => {
      points = next.map((point) => ({ ...point }));
      signature = '';
      applyParameterValue(agent, parameter, points);
    };
    const render = () => {
      if (!points.length) {
        const empty = document.createElement('div');
        empty.className = 'lab-agent-route-empty';
        empty.textContent = '尚无巡逻点；Controller 将停在原地。';
        list.replaceChildren(empty);
        return;
      }
      list.replaceChildren(...points.map((point, index) => {
        const row = document.createElement('div');
        row.className = 'lab-agent-route-item';
        const order = document.createElement('strong');
        order.textContent = String(index + 1);
        order.title = `巡逻点 ${index + 1}`;
        const xInput = document.createElement('input');
        xInput.type = 'number';
        xInput.min = '0';
        xInput.max = String(Math.max(0, (grid()?.width ?? 1) - 1));
        xInput.step = '1';
        xInput.value = String(point.x);
        xInput.title = '格子 X';
        xInput.setAttribute('aria-label', `巡逻点 ${index + 1} X`);
        const yInput = document.createElement('input');
        yInput.type = 'number';
        yInput.min = '0';
        yInput.max = String(Math.max(0, (grid()?.height ?? 1) - 1));
        yInput.step = '1';
        yInput.value = String(point.y);
        yInput.title = '格子 Y';
        yInput.setAttribute('aria-label', `巡逻点 ${index + 1} Y`);
        const removeButton = document.createElement('button');
        removeButton.type = 'button';
        removeButton.textContent = '删除';
        removeButton.title = `删除巡逻点 ${index + 1}`;
        const updateCoordinate = () => {
          const x = Number(xInput.value);
          const y = Number(yInput.value);
          const width = grid()?.width ?? 1;
          const height = grid()?.height ?? 1;
          if (!Number.isInteger(x) || !Number.isInteger(y)
            || x < 0 || y < 0 || x >= width || y >= height) {
            status.textContent = `巡逻点必须位于地图范围：X 0–${width - 1}，Y 0–${height - 1}。`;
            return;
          }
          commit(points.map((item, itemIndex) => itemIndex === index ? { x, y } : item));
        };
        xInput.addEventListener('change', updateCoordinate);
        yInput.addEventListener('change', updateCoordinate);
        removeButton.addEventListener('click', () => commit(points.filter((_, itemIndex) => itemIndex !== index)));
        row.append(order, xInput, yInput, removeButton);
        return row;
      }));
    };
    addButton.addEventListener('click', () => {
      const last = points[points.length - 1];
      const currentPosition = tilePosition(agent.tileIndex);
      const width = grid()?.width ?? 1;
      const next = last
        ? { x: (last.x + 1) % width, y: last.y }
        : { x: currentPosition.tileX, y: currentPosition.tileY };
      commit([...points, next]);
    });
    root.append(header, list, addButton);
    return {
      element: root,
      sync(value) {
        if (root.contains(document.activeElement)) return;
        const next = normalizeDungeonAgentTilePointList(value, parameter.defaultValue);
        const nextSignature = JSON.stringify(next);
        if (nextSignature === signature) return;
        points = next;
        signature = nextSignature;
        render();
      },
    };
  };

  const createParameterControl = (
    agent: DungeonAgentState,
    parameter: DungeonAgentControllerParameter,
  ): ParameterControl => {
    if (parameter.type === 'tile-list') return createTileListControl(agent, parameter);
    const control = parameter.type === 'select'
      ? document.createElement('select')
      : document.createElement('input');
    if (parameter.type === 'select') {
      control.replaceChildren(...parameter.options.map(({ value, label }) => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = label;
        return option;
      }));
    } else if (control instanceof HTMLInputElement) {
      control.type = parameter.type === 'boolean' ? 'checkbox' : parameter.type;
      if (parameter.type === 'number') {
        if (parameter.min !== undefined) control.min = String(parameter.min);
        if (parameter.max !== undefined) control.max = String(parameter.max);
        if (parameter.step !== undefined) control.step = String(parameter.step);
        if (parameter.defaultValue === undefined) control.placeholder = '自动';
      } else if (parameter.type === 'text') {
        control.placeholder = parameter.placeholder ?? '';
      }
    }
    control.title = parameter.description ?? '';
    control.addEventListener('change', () => {
      let value: unknown;
      if (parameter.type === 'boolean' && control instanceof HTMLInputElement) {
        value = control.checked;
      } else if (control.value.trim() === '' && parameter.defaultValue === undefined) {
        resetParameter(agent, parameter);
        return;
      } else {
        value = parameter.type === 'number' ? Number(control.value) : control.value;
      }
      applyParameterValue(agent, parameter, value);
    });
    return {
      element: control,
      sync(value) {
        if (document.activeElement === control) return;
        if (parameter.type === 'boolean' && control instanceof HTMLInputElement) control.checked = value === true;
        else control.value = value === undefined ? '' : String(value);
      },
    };
  };

  const renderControllerParameters = (agent: DungeonAgentState | undefined) => {
    const current = agent ? effectiveController(agent) : undefined;
    const nextKey = agent && current ? `${agent.entityId}:${current.config.controllerId}` : '';
    if (nextKey !== renderedParameterKey) {
      renderedParameterKey = nextKey;
      parameterControls.clear();
      if (!agent || !current?.definition) {
        controllerParameters.replaceChildren();
      } else if (!current.definition.parameters.length) {
        const empty = document.createElement('span');
        empty.className = 'lab-hint';
        empty.textContent = '此 Controller 没有可调参数。';
        controllerParameters.replaceChildren(empty);
      } else {
        controllerParameters.replaceChildren(...current.definition.parameters.map((parameter) => {
          const control = createParameterControl(agent, parameter);
          parameterControls.set(parameter.key, control);
          return createLabField(parameter.label, control.element);
        }));
      }
    }
    if (!agent || !current?.definition) return;
    current.definition.parameters.forEach((parameter) => {
      const control = parameterControls.get(parameter.key);
      if (!control) return;
      const value = current.config.parameters[parameter.key] ?? parameter.defaultValue;
      control.sync(value);
    });
  };

  return { render: renderControllerParameters, invalidate() { renderedParameterKey = ''; } };
}
