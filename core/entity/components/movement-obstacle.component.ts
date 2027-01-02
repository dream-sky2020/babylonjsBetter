import { allCorners, type OpenCorners, cornerFields, isOpenCorners } from '../../dungeon-space/index.ts';
import { createEntityDataId } from '../entity.utils.ts';
import type { ComponentDefinition, IComponent } from '../entity.types.ts';

export interface IMovementObstacleComponent extends IComponent {
  type: 'movement-obstacle';
  /** Runtime 没有覆盖状态时，阻碍是否默认生效。 */
  activeByDefault: boolean;
  openCorners?: OpenCorners;
}

export const componentDefinition: ComponentDefinition<IMovementObstacleComponent> = {
  type: 'movement-obstacle',
  version: 1,
  label: '移动阻碍',
  description: '声明阻碍的初始启用状态；运行时切换不会写回地图预设。',
  allowedEntityTypes: ['obstacle'],
  batch: { scope: 'same-kind', create: true, edit: true, delete: true },
  fields: [
    { path: 'activeByDefault', label: '默认生效', control: 'checkbox', batch: { editable: true } },
    ...cornerFields,
  ],
  createDefault: () => ({
    id: createEntityDataId('component'),
    type: 'movement-obstacle',
    version: 1,
    activeByDefault: true,
    openCorners: allCorners(false),
  }),
  validate: (component) => {
    const errors: string[] = [];
    if (typeof component.activeByDefault !== 'boolean') errors.push('activeByDefault 必须是布尔值。');
    if (component.openCorners !== undefined && !isOpenCorners(component.openCorners)) errors.push('四个通行角均须为布尔值。');
    return errors;
  },
};
