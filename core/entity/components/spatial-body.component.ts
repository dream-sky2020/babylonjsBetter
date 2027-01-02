import { motionFields, responseModes, validateMotion, type PushMotion } from '../../dungeon-actions/pushMotion.ts';
import type { ComponentDefinition, IComponent } from '../entity.types.ts';
import { createEntityDataId } from '../entity.utils.ts';

export type PushStrategy = 'top-only' | 'all';
export type PushResponseStrategy = PushStrategy | 'inherit';
export type PushPolicy = PushMotion & {
  pushStrategy?: PushStrategy;
  receivedPushStrategy?: PushResponseStrategy;
  pushPriority?: number;
};
export const pushPriorityField = {
  path: 'pushPriority', label: '推动策略优先级（默认 0）', control: 'number' as const, step: 1, optional: true,
};
export const pushStrategyField = {
  path: 'pushStrategy', label: '发起推动时的策略', control: 'select' as const,
  options: [{ value: 'top-only', label: 'A · 只推最上层（默认）' }, { value: 'all', label: 'B · 整组推动' }],
};
export const validatePushStrategy = (strategy: unknown, priority?: unknown) => {
  const errors: string[] = [];
  if (strategy !== undefined && strategy !== 'top-only' && strategy !== 'all') errors.push('pushStrategy 无效。');
  if (priority !== undefined && !Number.isSafeInteger(priority)) errors.push('推动策略优先级必须是安全整数。');
  return errors;
};

/** Initial values only. The attachment owns the initial anchor. */
export interface ISpatialBodyComponent extends IComponent, PushPolicy {
  type: 'spatial-body';
  activeByDefault: boolean;
  mobility: 'fixed' | 'movable';
  pushable: boolean;
  initialFacing: 'north' | 'east' | 'south' | 'west';
  movementProfileId: string;
}

export const validateSpatialBody = (value: ISpatialBodyComponent): string[] => {
  const errors = validatePushStrategy(value.pushStrategy, value.pushPriority);
  if (value.receivedPushStrategy !== 'inherit' && validatePushStrategy(value.receivedPushStrategy).length) {
    errors.push('被推动时的策略无效。');
  }
  errors.push(...validateMotion(value));
  if (value.version !== 1) errors.push('spatial-body version 必须是 1。');
  if (typeof value.activeByDefault !== 'boolean') errors.push('activeByDefault 必须是布尔值。');
  if (!['fixed', 'movable'].includes(value.mobility)) errors.push('mobility 必须是 fixed 或 movable。');
  if (typeof value.pushable !== 'boolean') errors.push('pushable 必须是布尔值。');
  if (value.mobility === 'fixed' && value.pushable) errors.push('固定物体不能被推动。');
  if (!['north', 'east', 'south', 'west'].includes(value.initialFacing)) errors.push('initialFacing 无效。');
  if (typeof value.movementProfileId !== 'string' || !value.movementProfileId.trim()) errors.push('movementProfileId 不能为空。');
  for (const field of ['tileX', 'tileY', 'position', 'anchor']) {
    if (field in value) errors.push(`${field} 不能重复保存挂载位置。`);
  }
  return errors;
};

export const componentDefinition: ComponentDefinition<ISpatialBodyComponent> = {
  type: 'spatial-body', version: 1, label: '空间物体',
  description: '初始生效、运动能力与朝向；位置由唯一空间挂载定义。',
  allowedEntityTypes: ['spatial-object', 'obstacle', 'dungeon-agent'],
  allowMultiple: false,
  batch: { scope: 'compatible', create: true, edit: true, delete: true },
  fields: [
    { path: 'activeByDefault', label: '默认生效', control: 'checkbox', batch: { editable: true } },
    { path: 'mobility', label: '运动能力', control: 'select', options: [{ value: 'fixed', label: '固定' }, { value: 'movable', label: '可移动' }], batch: { editable: true } },
    { path: 'pushable', label: '允许推动', control: 'checkbox', batch: { editable: true } },
    { ...pushStrategyField, batch: { editable: true } },
    { path: 'receivedPushStrategy', label: '被推动时的策略', control: 'select', batch: { editable: true },
      options: [{ value: 'inherit', label: '继承发起者（默认）' }, { value: 'top-only', label: 'A · 只推最上层' }, { value: 'all', label: 'B · 整组推动' }] },
    { path: 'receivedPushMode', label: '被推动时的运动模式', control: 'select', batch: { editable: true },
      options: Object.entries(responseModes).map(([value, label]) => ({ value, label })) },
    ...motionFields.map(field => ({ ...field, batch: { editable: true } })),
    { ...pushPriorityField, batch: { editable: true } },
    { path: 'initialFacing', label: '初始朝向', control: 'select', options: ['north', 'east', 'south', 'west'].map(value => ({ value, label: value })), batch: { editable: true } },
    { path: 'movementProfileId', label: '移动规则', control: 'text', batch: { editable: true } },
  ],
  createDefault: () => ({ id: createEntityDataId('component'), type: 'spatial-body', version: 1, activeByDefault: true, mobility: 'fixed', pushable: false, initialFacing: 'south', movementProfileId: 'ground' }),
  validate: validateSpatialBody,
};
