import { parse, type TomlTable } from 'smol-toml';

export type ItemDefinitions = Readonly<Record<string, Readonly<TomlTable>>>;

export function isItemDefinitions(value: unknown): value is ItemDefinitions {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.values(value).every(item => item && typeof item === 'object' && !Array.isArray(item));
}

export function parseItemDefinitions(source: string): ItemDefinitions {
  const { items } = parse(source);
  if (!isItemDefinitions(items)) throw new Error('物品定义需要 [items.<物品键>] 表。');
  return items;
}

export function itemName(items: ItemDefinitions, key: string): string {
  const name = Object.hasOwn(items, key) ? items[key].name : undefined;
  return typeof name === 'string' && name.trim() ? name : key;
}

export function itemDescription(items: ItemDefinitions, key: string): string {
  const description = Object.hasOwn(items, key) ? items[key].description : undefined;
  return typeof description === 'string' && description.trim() ? description : '暂无描述';
}
