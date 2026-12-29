import { parse } from 'smol-toml';

export type Attributes = { [key: string]: number | Attributes };
export type CharacterDefinition = { name: string; attributes?: Attributes; statuses?: Attributes };
export type CharacterDefinitions = Readonly<Record<string, CharacterDefinition>>;

function table(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

export function isAttributes(value: unknown): value is Attributes {
  return table(value) && Object.entries(value).every(([key, entry]) =>
    !!key.trim() && (Number.isFinite(entry) || isAttributes(entry)));
}

export function isCharacterDefinitions(value: unknown): value is CharacterDefinitions {
  return table(value) && Object.entries(value).every(([id, character]) =>
    !!id.trim() && table(character) && typeof character.name === 'string' && !!character.name.trim()
    && (character.attributes === undefined || isAttributes(character.attributes))
    && (character.statuses === undefined || isAttributes(character.statuses)));
}

export function parseCharacterDefinitions(source: string): CharacterDefinitions {
  const { characters } = parse(source);
  if (!isCharacterDefinitions(characters)) throw new Error('请检查 [characters.<ID>] 的名称、属性和状态数值。');
  return characters;
}

export function readAttribute(attributes: Attributes | undefined, ...path: string[]): number {
  let value: Attributes | number | undefined = attributes;
  for (const key of path) {
    if (!value || typeof value === 'number' || !Object.hasOwn(value, key)) return 0;
    value = value[key];
  }
  return typeof value === 'number' ? value : 0;
}
