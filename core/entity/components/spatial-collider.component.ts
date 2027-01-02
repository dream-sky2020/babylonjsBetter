import { validCells, type CellOffset } from '../../dungeon-space/dungeonCells.ts';
import { allCorners, type OpenCorners, cornerFields, isOpenCorners } from '../../dungeon-space/index.ts';
import type { ComponentDefinition, IComponent } from '../entity.types.ts';
import { ALL_COLLISION_LAYERS, DEFAULT_COLLISION_LAYER, validateCollisionBits } from '../../dungeon-spatial/dungeonCollisionFilter.ts';
import { createEntityDataId } from '../entity.utils.ts';

export interface ISpatialColliderComponent extends IComponent {
  type: 'spatial-collider';
  response: 'block' | 'trigger';
  cells?: CellOffset[];
  openCorners: OpenCorners;
  collisionLayer?: number;
  collisionMask?: number;
}

export const validateSpatialCollider = (value: ISpatialColliderComponent): string[] => {
  const errors: string[] = [];
  if (value.version !== 2) errors.push('spatial-collider version 必须是 2。');
  if (!['block', 'trigger'].includes(value.response)) errors.push('response 无效。');
  if (value.cells !== undefined && !validCells(value.cells)) errors.push('占用范围须包含至少一个格子，偏移必须是不重复的整数坐标。');
  if (!isOpenCorners(value.openCorners)) errors.push('四个通行角均须为布尔值。');
  errors.push(...validateCollisionBits(value));
  return errors;
};

export const componentDefinition: ComponentDefinition<ISpatialColliderComponent> = {
  type: 'spatial-collider', version: 2, label: '格子碰撞',
  allowedEntityTypes: ['spatial-object', 'obstacle', 'dungeon-agent'], allowMultiple: true,
  batch: { scope: 'compatible', create: true, edit: true, delete: true },
  fields: [
    { path: 'collisionLayer', label: '碰撞层', control: 'number', min: 0, max: 0xffffffff, step: 1, batch: { editable: true } },
    { path: 'collisionMask', label: '碰撞掩码', control: 'number', min: 0, max: 0xffffffff, step: 1, batch: { editable: true } },
    { path: 'response', label: '响应', control: 'select', options: ['block', 'trigger'].map(value => ({ value, label: value })), batch: { editable: true } },
    ...cornerFields,
  ],
  createDefault: () => ({ id: createEntityDataId('component'), type: 'spatial-collider', version: 2, collisionLayer: DEFAULT_COLLISION_LAYER, collisionMask: ALL_COLLISION_LAYERS, response: 'block', openCorners: allCorners(true) }),
  validate: validateSpatialCollider,
};
