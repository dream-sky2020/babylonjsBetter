import { isAttributes, type Attributes } from '../character-definitions/characterDefinitions.ts';
import type { ItemDefinitions } from '../item-definitions/itemDefinitions.ts';
import type { PartyCharacter } from './partyCharacters.ts';

function add(target: Attributes, bonus: Attributes) {
  for (const [key, value] of Object.entries(bonus)) {
    const current = Object.hasOwn(target, key) ? target[key] : undefined;
    if (current !== undefined && typeof current !== typeof value) {
      throw new Error('属性不能同时是数值和分组：' + key);
    }
    const next = typeof value === 'number'
      ? (typeof current === 'number' ? current : 0) + value
      : add(typeof current === 'object' ? current : {}, value);
    Object.defineProperty(target, key, { value: next, enumerable: true, configurable: true, writable: true });
  }
  return target;
}

export function equipmentBonus(items: ItemDefinitions, key: string): Attributes {
  const rule = Object.hasOwn(items, key) ? items[key].equipment : undefined;
  const result: Attributes = {};
  if (!rule || typeof rule !== 'object') return result;
  if ('attributes' in rule && isAttributes(rule.attributes)) add(result, rule.attributes);
  if ('combat' in rule && isAttributes(rule.combat)) add(result, { combat: rule.combat });
  return result;
}

export function effectiveAttributes(character: PartyCharacter, items: ItemDefinitions): Attributes {
  const result = structuredClone(character.attributes ?? {});
  const { equipment = {}, equipmentLinks: links = {}, equipmentSlots } = character;
  // Each occupied slot must allow activation. Copies with different anchors stack.
  const inactive = new Set(equipmentSlots.filter(slot => !slot.canActivate)
    .map(({ id }) => Object.hasOwn(links, id) ? links[id] : id));
  for (const [id, key] of Object.entries(equipment)) {
    if (Object.hasOwn(links, id) || inactive.has(id)) continue;
    add(result, equipmentBonus(items, key));
  }
  return result;
}
