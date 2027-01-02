import { createEntityDataId } from '../entity.utils.ts';
import type { ComponentDefinition, IComponent } from '../entity.types.ts';

import { parseVisualCollection, type VisualObjectDefinition } from '../../visual-object/visualObjects.ts';
import { upgradeVisualComponent } from '../../map-document/dungeonMapDocument.visualMigration.ts';
export type { VisualObjectDefinition };
export type VisualDisplay = {
  compensation?: 'grid' | 'position-only' | 'none';
  followFacing?: boolean;
  followStackPriority?: boolean;
};
export interface IVisualObjectsComponent extends IComponent {
  type: 'visual-objects';
  display?: VisualDisplay;
  objects: VisualObjectDefinition[];
}
export const validVisualId = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/.test(value) &&
  !['constructor', 'prototype'].includes(value);
export function validateVisualObjects(component: IVisualObjectsComponent): string[] {
  try {
    const { version, objects, display } = upgradeVisualComponent(component) as IVisualObjectsComponent;
    if (version !== 2 || !Array.isArray(objects) || !objects.length) return ['视觉对象组件需要非空 V2 对象列表。'];
    if (
      display !== undefined &&
      (!display ||
        typeof display !== 'object' ||
        Array.isArray(display) ||
        (display.compensation !== undefined &&
          !['grid', 'position-only', 'none'].includes(display.compensation)) ||
        [display.followFacing, display.followStackPriority].some((v) => v !== undefined && typeof v !== 'boolean'))
    )
      return ['实体显示设置无效'];
    const ids = new Set<string>();
    for (const entry of objects) {
      if (!entry || !validVisualId(entry.id)) return ['视觉对象 ID 无效'];
      if (ids.has(entry.id)) return ['视觉对象 ID 重复：' + entry.id];
      ids.add(entry.id);
      if (entry.followStackPriority !== undefined && typeof entry.followStackPriority !== 'boolean')
        return ['followStackPriority 必须是布尔值'];
      if (
        entry.kind === 'model' &&
        (!/^resources\/[^?#]+\.(glb|gltf)$/i.test(entry.modelPath) ||
          entry.modelPath.includes('\\') ||
          entry.modelPath.split('/').some((p) => !p || p === '..' || p === '.'))
      )
        return ['模型必须使用 resources 内的 GLB 或 GLTF'];
    }
    parseVisualCollection(objects);
    return [];
  } catch (error) {
    return [error instanceof Error ? error.message : String(error)];
  }
}

export const componentDefinition: ComponentDefinition<IVisualObjectsComponent> = {
  type: 'visual-objects',
  version: 2,
  label: '加载视觉对象',
  description: '按稳定 ID 管理视觉层级、几何体、灯光和模型。',
  allowedEntityTypes: ['visual-object', 'dungeon-agent'],
  allowMultiple: false,
  fields: [
    {
      path: 'display.compensation',
      label: '俯视补偿',
      control: 'select',
      options: [
        { value: 'position-only', label: '仅位置' },
        { value: 'grid', label: '网格对齐' },
        { value: 'none', label: '不补偿' },
      ],
    },
    { path: 'display.followFacing', label: '跟随实体朝向', control: 'checkbox' },
    { path: 'display.followStackPriority', label: '跟随堆叠优先级', control: 'checkbox' },
    { path: 'objects', label: '视觉对象', control: 'json' },
  ],
  createDefault: () => ({
    id: createEntityDataId('component'),
    type: 'visual-objects',
    version: 2,
    display: { compensation: 'position-only', followFacing: true, followStackPriority: true },
    objects: [
      {
        id: 'light',
        name: '点光源',
        kind: 'light',
        light: { primitive: 'point', position: [0, 0.5, 0], range: 3 },
        color: '#ffdc75',
        intensity: 1.2,
      },
    ],
  }),
  validate: validateVisualObjects,
};
