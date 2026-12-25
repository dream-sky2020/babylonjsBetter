import type { EntityComponentInput } from '../entity/components/event.component.ts';
import type { DungeonMapDocumentV2 } from '../map-document/dungeonMapDocument.types.ts';
import { MAX_DIALOGUE_DATA_INPUT_LENGTH } from '../dialogue-map/dialogueMap.types.ts';
import { parse, stringify } from 'smol-toml';

function resolveComponent(map: DungeonMapDocumentV2, ownerId: string, name: string, binding: EntityComponentInput) {
  const entityId = binding.entity === 'specified' ? binding.entityId : ownerId;
  const failed = (reason: string): never => {
    throw new Error(`对话入参「${name}」读取 ${entityId}/${binding.component}.${binding.path.join('.')} 失败：${reason}`);
  };
  if (!map.entities.some(entity => entity.id === entityId && entity.enabled !== false)) failed('实体不存在或已禁用。');
  const components = (Object.hasOwn(map.components, binding.component) ? map.components[binding.component] : [])
    .filter(component => component.entityId === entityId && component.enabled !== false);
  if (components.length !== 1) failed(components.length ? '该实体有多个同类组件。' : '找不到已启用的组件。');
  return { component: components[0], failed };
}

export function readDungeonDialogueComponentInput(map: DungeonMapDocumentV2, ownerId: string, name: string, binding: EntityComponentInput): string | number | boolean {
  const { component, failed } = resolveComponent(map, ownerId, name, binding);
  let value: unknown = component;
  for (const field of binding.path) {
    if (value === null || typeof value !== 'object' || !Object.hasOwn(value, field)) failed('找不到字段。');
    value = (value as Record<string, unknown>)[field];
  }
  if (typeof value === 'boolean' || typeof value === 'number' && Number.isSafeInteger(value)
    || typeof value === 'string' && value.length <= MAX_DIALOGUE_DATA_INPUT_LENGTH) return value;
  return failed('字段需要是整数、布尔值或有效长度的字符串。');
}

export function addDungeonDialogueTomlValue(map: DungeonMapDocumentV2, ownerId: string, name: string,
  binding: EntityComponentInput, fieldPath: string, amount: number): string {
  if (binding.component !== 'entity-data' || binding.path.length !== 1 || binding.path[0] !== 'toml') {
    throw new Error(`对话入参「${name}」需要绑定实体的 entity-data.toml 才能写回。`);
  }
  const { component, failed } = resolveComponent(map, ownerId, name, binding);
  if (typeof component.toml !== 'string') return failed('TOML 字段不存在。');
  const text = addTomlInteger(component.toml,fieldPath,amount,failed);
  component.toml = text;
  return text;
}

export function addTomlInteger(source: string, fieldPath: string, amount: number,
  failed: (message: string) => never = message => { throw Error(message); }): string {
  const data = parse(source, { integersAsBigInt: 'asNeeded' });
  const path = fieldPath.split('.');
  const key = path.pop()!;
  let parent: unknown = data;
  for (const field of path) {
    if (!parent || typeof parent !== 'object' || !Object.hasOwn(parent, field)) return failed(`找不到 ${fieldPath}。`);
    parent = (parent as Record<string, unknown>)[field];
  }
  if (!parent || typeof parent !== 'object' || !Object.hasOwn(parent, key)) return failed(`找不到 ${fieldPath}。`);
  const record = parent as Record<string, unknown>;
  const current = record[key];
  if (typeof current !== 'number' || !Number.isSafeInteger(current) || !Number.isSafeInteger(amount)) {
    return failed(`${fieldPath} 需要整数。`);
  }
  const next = current + amount;
  if (!Number.isSafeInteger(next) || next < 0) return failed(`${fieldPath} 不能小于 0 或超出整数范围。`);
  record[key] = next;
  const text = stringify(data);
  if (text.length > MAX_DIALOGUE_DATA_INPUT_LENGTH) return failed('写回后的文本超出对话入参长度限制。');
  return text;
}
