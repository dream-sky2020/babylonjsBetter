import {
  flagKeys,
  motionFlags,
  pushCurves,
  motionNumbers,
  motionKeys,
  pushModes,
  responseModes,
} from '../../../../core/dungeon-actions/pushMotion.ts';
import type { ServiceDescriptions, ServiceField } from '../../../kit/serviceActions.ts';

const owner = 'dungeon-map-loader';
const actor = { label: '目标角色', kind: 'actor' } as const;
const agent = { label: '目标 Agent', kind: 'agent' } as const;
const tile = { label: '落点', kind: 'tile' } as const;
const cardinal = { north: '北', east: '东', south: '南', west: '西' };
const facing = { label: '朝向', kind: 'direction', options: cardinal } as const;
const controller = {
  controllerId: { label: '控制器', kind: 'controller' },
  parameters: { label: '控制器参数', kind: 'json', optional: true },
} as const;
const flag = (label: string, value = false): ServiceField => ({ label, kind: 'boolean', default: value });
const priority = { label: '堆叠优先级', kind: 'integer' } as const;
const strategies = { 'top-only': 'A · 只推最上层', all: 'B · 整组推动' };
const pushFields = {
  pushCurve: { label: '推动曲线', kind: 'enum', options: pushCurves, optional: true },
  ...(Object.fromEntries(
    flagKeys.map((key) => [key, { label: motionFlags[key], kind: 'boolean', optional: true }]),
  ) as Record<string, ServiceField>),
  pushMode: { label: '发起推动时的运动模式', kind: 'enum', options: pushModes, optional: true },
  ...(Object.fromEntries(
    motionKeys.map((key) => [
      key,
      { ...motionNumbers[key], kind: key === 'pushSlideTiles' ? 'integer' : 'number', optional: true },
    ]),
  ) as Record<string, ServiceField>),
  pushStrategy: { label: '发起推动时的策略', kind: 'enum', options: strategies, optional: true },
  pushPriority: { label: '推动策略优先级', kind: 'integer', optional: true },
} as const;
const agentPushFields = {
  receivedPushMode: { label: '被推动时的运动模式', kind: 'enum', options: responseModes, optional: true },
  ...pushFields,
  receivedPushStrategy: {
    label: '被推动时的策略',
    kind: 'enum',
    optional: true,
    options: { inherit: '继承发起者', ...strategies },
  },
} as const;
const groupFields = {
  ...agentPushFields,
  resetPushPolicy: flag('恢复推动策略、运动和优先级'),
  entityId: agent,
  controllerId: { ...controller.controllerId, optional: true },
  parameters: controller.parameters,
  tileId: { ...tile, optional: true },
  facing: { ...facing, optional: true },
  stackPriority: { ...priority, optional: true },
  resetFacing: flag('恢复初始朝向'),
  resetController: flag('恢复地图控制器'),
  resetPosition: flag('回到起点'),
  resetStackPriority: flag('恢复地图优先级'),
};
const describe = (category: string, label: string, description: string, fields: Record<string, ServiceField>) => ({
  owner,
  category,
  label,
  description,
  fields,
});
export const actors = {
  'actor.teleport': describe('角色', '传送角色', '传送玩家或 Agent 到指定空闲格。', {
    entityId: actor,
    tileId: tile,
  }),
  'actor.move-step': describe('角色', '让角色走一格', '按移动和碰撞规则走一格，等待动作完成。', {
    entityId: actor,
    direction: {
      kind: 'direction',
      label: '移动方向',
      options: {
        ...cardinal,
        'north-east': '东北',
        'north-west': '西北',
        'south-east': '东南',
        'south-west': '西南',
      },
    },
  }),
  'actor.set-facing': describe('角色', '设置角色朝向', '立即改变空闲角色的朝向。', { entityId: actor, facing }),
};
export const obstacles = {
  'obstacle.set-active': describe('地图', '设置障碍启用状态', '改变当前地图障碍的启用状态。', {
    entityId: { label: '障碍实体 ID', kind: 'entity' },
    active: { label: '启用障碍', kind: 'boolean' },
  }),
};
export const playerPolicies = {
  'player.set-push-policy': describe(
    '角色',
    '设置玩家推动规则',
    '修改玩家推动策略、运动参数或优先级，留空项保持原值。',
    pushFields,
  ),
  'player.reset-push-policy': describe(
    '角色',
    '恢复玩家推动规则',
    '恢复玩家出生配置的推动策略、运动和优先级。',
    {},
  ),
};
export const agents = {
  'agent.set-push-policy': describe(
    'Agent',
    '设置 Agent 推动规则',
    '可单独调整策略、运动模式、速度、惯性或优先级。',
    {
      entityId: agent,
      ...agentPushFields,
    },
  ),
  'agent.reset-push-policy': describe('Agent', '恢复 Agent 推动规则', '恢复地图中的推动策略、运动和优先级。', {
    entityId: agent,
  }),
  'agent.set-controller': describe('Agent', '切换控制器', '覆盖当前地图中的控制器和参数。', {
    entityId: agent,
    ...controller,
  }),
  'agent.reset-controller': describe('Agent', '恢复控制器', '恢复地图配置的控制器。', { entityId: agent }),
  'agent.set-stack-priority': describe('Agent', '设置堆叠优先级', '仅影响当前运行中的堆叠顺序。', {
    entityId: agent,
    priority,
  }),
  'agent.reset-stack-priority': describe('Agent', '恢复堆叠优先级', '清除运行时优先级覆盖。', { entityId: agent }),
  'agent.reset': describe('Agent', '重置一组 Agent', '默认恢复起点、朝向和控制器，保留当前堆叠优先级。', {
    entityIds: { kind: 'array', label: '要重置的 Agent', item: agent },
    resetPushPolicy: flag('恢复推动策略、运动和优先级'),
    resetPosition: flag('回到起点', true),
    resetController: flag('恢复地图控制器', true),
    resetFacing: flag('恢复初始朝向', true),
    resetStackPriority: flag('恢复地图优先级'),
  }),
  'agent.configure-group': describe(
    'Agent',
    '批量配置 Agent',
    '先检查全部目标和落点，再同步应用各项设置。留空的属性保持原值。',
    { agents: { kind: 'array', label: '成员', item: { label: 'Agent', kind: 'object', fields: groupFields } } },
  ),
};
export default { ...actors, ...obstacles, ...agents, ...playerPolicies } satisfies ServiceDescriptions;
