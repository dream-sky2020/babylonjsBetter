import { visibleAttributes, type AttributeDefinitions } from '../attribute-definitions/attributeDefinitions.ts';
import { readAttribute, type Attributes } from '../character-definitions/characterDefinitions.ts';
import type { ItemDefinitions } from '../item-definitions/itemDefinitions.ts';
import type { PartyCharacter } from '../party-data/partyCharacters.ts';
import { effectiveAttributes, equipmentBonus } from '../party-data/effectiveAttributes.ts';
import { equipItem, unequipItem } from './equipItem.ts';

const color = (value: number) => value > 0 ? '#74e6a2' : value < 0 ? '#ff8585' : '#b0c3d4';

export function equipmentStats(character: PartyCharacter, inventory: Record<string, number>,
  items: ItemDefinitions, slot: string, key: string, action: 'inspect' | 'equip' | 'unequip', definitions: AttributeDefinitions) {
  const result = action === 'equip' ? equipItem(character, inventory, items, slot, key)
    : action === 'unequip' ? unequipItem(character, inventory, slot) : undefined;
  return equipmentBonusRows(items, key, definitions, result && {
    before: effectiveAttributes(character, items),
    after: effectiveAttributes(result.character, items),
  });
}

export function equipmentBonusRows(items: ItemDefinitions, key: string, definitions: AttributeDefinitions, comparison?: { before: Attributes; after: Attributes }) {
  const bonuses = equipmentBonus(items, key);
  const format = (n: number) => String(Number(n.toPrecision(12)));
  return visibleAttributes(definitions).map(({ id, name, path }) => ({
    id, name, bonus: readAttribute(bonuses, ...path),
    before: readAttribute(comparison?.before, ...path),
    after: readAttribute(comparison?.after, ...path),
  })).filter(row => row.bonus !== 0 || format(row.before) !== format(row.after))
    .map(({ id, name, bonus, before, after }) => ({
      id, name, bonus: bonus ? (bonus > 0 ? '+' : '') + format(bonus) : '—',
      bonusColor: color(bonus),
      change: comparison ? format(before) + ' → ' + format(after) : '',
      color: color(format(before) === format(after) ? 0 : after - before),
    }));
}
