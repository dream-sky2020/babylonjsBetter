import { allCorners, type OpenCorners, cornerFields, isOpenCorners } from '../../dungeon-space/index.ts';
import { motionFields, validateMotion, type PushMotion } from '../../dungeon-actions/pushMotion.ts';
import { pushPriorityField, pushStrategyField, validatePushStrategy, type PushStrategy } from './spatial-body.component.ts';
import { validateCollisionBits } from '../../dungeon-spatial/dungeonCollisionFilter.ts';
import { createEntityDataId } from '../entity.utils.ts';
import type { ComponentDefinition, IComponent } from '../entity.types';

/** 角色出生声明；位置由 Entity 的 tile 空间挂载表达。 */
export interface IActorSpawnComponent extends IComponent, PushMotion {
  type: 'actor-spawn';
  pushStrategy?: PushStrategy;
  pushPriority?: number;
  openCorners?: OpenCorners;
  collisionLayer?: number;
  collisionMask?: number;
}

export const componentDefinition: ComponentDefinition<IActorSpawnComponent> = {
  type: 'actor-spawn',
  version: 1,
  label: '角色出生声明',
  description: '声明角色出生于此实体挂载的格子。',
  allowedEntityTypes: ['spawn-point'],
  batch: { scope: 'same-kind', create: true, edit: true, delete: true },
  fields: [
    pushStrategyField,
    pushPriorityField,
    ...motionFields,
    { path: 'collisionLayer', label: '玩家碰撞层', control: 'number', min: 0, max: 0xffffffff, step: 1 },
    { path: 'collisionMask', label: '玩家碰撞掩码', control: 'number', min: 0, max: 0xffffffff, step: 1 },
    ...cornerFields,
  ],
  createDefault: () => ({
    id: createEntityDataId('component'),
    type: 'actor-spawn',
    version: 1,
    openCorners: allCorners(true),
  }),
  validate: (component) => {
    const errors = [...validateCollisionBits(component), ...validateMotion(component), ...validatePushStrategy(component.pushStrategy, component.pushPriority)];
    if ('tileX' in component || 'tileY' in component) errors.push('出生位置必须由 tile 空间挂载表达，不能保存 tileX/tileY。');
    if (component.openCorners !== undefined && !isOpenCorners(component.openCorners)) errors.push('四个通行角均须为布尔值。');
    return errors;
  },
};
