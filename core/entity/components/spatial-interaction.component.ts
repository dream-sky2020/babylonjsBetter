import type { ComponentDefinition, IComponent } from '../entity.types.ts';
import { createEntityDataId } from '../entity.utils.ts';
import { DUNGEON_EIGHT_WAY_MOVEMENT_DIRECTIONS, type DungeonMovementDirection } from '../../dungeon-movement/dungeonMovement.direction.ts';

export type PlayerPushResponse = 'block' | 'push' | 'swap' | 'guide';
export type PlayerGuideDirections = Readonly<Partial<Record<DungeonMovementDirection, DungeonMovementDirection>>>;

export const SPATIAL_CONTACT_DIRECTION_LABELS: Readonly<Record<DungeonMovementDirection, string>> = {
  north: '北', 'north-east': '东北', east: '东', 'south-east': '东南',
  south: '南', 'south-west': '西南', west: '西', 'north-west': '西北',
};

export interface ISpatialInteractionComponent extends IComponent {
  type: 'spatial-interaction';
  onPlayerPush: PlayerPushResponse;
  /** Keys are the player's attempted movement directions in map coordinates. */
  guideDirections?: PlayerGuideDirections;
}

const movementDirections = new Set<string>(DUNGEON_EIGHT_WAY_MOVEMENT_DIRECTIONS);

export const validateSpatialInteraction = (value: ISpatialInteractionComponent): string[] => {
  const errors: string[] = [];
  if (value.version !== 1) errors.push('spatial-interaction version 必须是 1。');
  if (!['block', 'push', 'swap', 'guide'].includes(value.onPlayerPush)) errors.push('玩家接触响应必须是 block、push、swap 或 guide。');
  const directions = value.guideDirections;
  if (directions === undefined) return errors;
  if (!directions || typeof directions !== 'object' || Array.isArray(directions)) {
    errors.push('导向方向必须是由移动方向到移动方向的映射。');
    return errors;
  }
  for (const [input, output] of Object.entries(directions)) {
    if (!movementDirections.has(input) || (output !== undefined && (typeof output !== 'string' || !movementDirections.has(output) || output === input))) {
      errors.push(`导向方向 ${input} 必须映射到另一个有效的移动方向。`);
    }
  }
  return errors;
};

export const componentDefinition: ComponentDefinition<ISpatialInteractionComponent> = {
  type: 'spatial-interaction', version: 1, label: '空间交互',
  description: '玩家移动遇到此实体时，按配置阻挡、换位、推动或走向另一格。导向按地图上的输入方向配置，留空时受阻。',
  allowedEntityTypes: ['spatial-object', 'obstacle', 'dungeon-agent'],
  allowMultiple: false,
  batch: { scope: 'compatible', create: true, edit: true, delete: true },
  fields: [{
    path: 'onPlayerPush', label: '玩家接触响应', control: 'select',
    options: [{ value: 'block', label: '阻挡' }, { value: 'swap', label: '换位' }, { value: 'push', label: '推动' }, { value: 'guide', label: '导向' }],
    batch: { editable: true },
  }, ...DUNGEON_EIGHT_WAY_MOVEMENT_DIRECTIONS.map(input => ({
    path: `guideDirections.${input}`, label: `向${SPATIAL_CONTACT_DIRECTION_LABELS[input]}移动时导向`,
    control: 'select' as const, optional: true, visibleWhen: { path: 'onPlayerPush', equals: 'guide' },
    options: DUNGEON_EIGHT_WAY_MOVEMENT_DIRECTIONS.filter(output => output !== input)
      .map(output => ({ value: output, label: SPATIAL_CONTACT_DIRECTION_LABELS[output] })),
  }))],
  createDefault: () => ({ id: createEntityDataId('component'), type: 'spatial-interaction', version: 1, onPlayerPush: 'block' }),
  validate: validateSpatialInteraction,
};
