import type { AttributeDefinitions } from '../attribute-definitions/attributeDefinitions.ts';
import { itemDescription, itemName, type ItemDefinitions } from '../item-definitions/itemDefinitions.ts';
import { equipmentBonusRows } from '../party-equipment/equipmentStats.ts';

export const COLUMNS = 2;
export const VISIBLE_ROWS = 5;
export const PAGE_SIZE = COLUMNS * VISIBLE_ROWS;

export function inventoryPage(inventory: Record<string, number>, requestedRow: number, selectedItemKey = '', definitions: ItemDefinitions = {}, rules?: AttributeDefinitions) {
  const entries = Object.entries(inventory);
  const rows = Math.ceil(entries.length / COLUMNS);
  const lastStart = Math.max(0, rows - VISIBLE_ROWS);
  const firstRow = Math.max(0, Math.min(requestedRow, lastStart));
  const items = Array.from({ length: PAGE_SIZE }, (_, slot) => {
    const entry = entries[firstRow * COLUMNS + slot];
    // Numeric placeholders cannot collide with string inventory keys.
    return entry ? { key: entry[0], name: itemName(definitions, entry[0]), count: String(entry[1]), occupied: true, selected: entry[0] === selectedItemKey }
      : { key: slot, name: '', count: '', occupied: false, selected: false };
  });
  const selected = selectedItemKey && Object.hasOwn(inventory, selectedItemKey);
  const statRows = selected && rules ? equipmentBonusRows(definitions, selectedItemKey, rules) : [];
  return {
    firstRow,
    bindings: {
      'inventory.selectedName': selected ? itemName(definitions, selectedItemKey) : '请选择物品',
      'inventory.selectedDescription': selected ? itemDescription(definitions, selectedItemKey) : '',
      'inventory.statRows': statRows,
      'inventory.hasStats': statRows.length > 0,
      'inventory.items': items,
      'inventory.empty': entries.length === 0,
      'inventory.prev': firstRow > 0,
      'inventory.next': firstRow < lastStart,
    },
  };
}
