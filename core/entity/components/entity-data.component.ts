import type { ComponentDefinition, IComponent } from '../entity.types.ts';
import { createEntityDataId } from '../entity.utils.ts';

export interface IEntityDataComponent extends IComponent {
  type: 'entity-data';
  text: string;
  /** Older map documents can omit this field. */
  toml?: string;
}

export function validateEntityData(component: IEntityDataComponent): string[] {
  const errors: string[] = [];
  if (component.version !== 1 || typeof component.text !== 'string') errors.push('实体数据需要版本 1 和一个文本字段。');
  if (component.toml !== undefined && typeof component.toml !== 'string') errors.push('实体数据的 TOML 字段必须是字符串。');
  return errors;
}

export const componentDefinition: ComponentDefinition<IEntityDataComponent> = {
  type: 'entity-data',
  version: 1,
  label: '实体数据',
  description: '保存可直接编辑的多行文本。',
  allowedEntityTypes: ['dungeon-agent', 'interaction-point', 'visual-object', 'spatial-object', 'obstacle'],
  fields: [
    { path: 'text', label: '文本', control: 'textarea' },
    { path: 'toml', label: 'TOML', control: 'textarea' },
  ],
  createDefault: () => ({ id: createEntityDataId('component'), type: 'entity-data', version: 1, text: '', toml: '' }),
  validate: validateEntityData,
};
