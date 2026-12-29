import type { ItemDefinitions } from '../item-definitions/itemDefinitions.ts';
import type { PartyCharacter } from '../party-data/partyCharacters.ts';

function releasedSlots(character: PartyCharacter, slotId: string) {
  const equipment = character.equipment ?? {};
  const links = character.equipmentLinks ?? {};
  if (!Object.hasOwn(equipment, slotId)) return;
  const anchor = Object.hasOwn(links, slotId) ? links[slotId] : slotId;
  const occupied = character.equipmentSlots.filter(slot => slot.id === anchor
    || (Object.hasOwn(links, slot.id) && links[slot.id] === anchor));
  if (!occupied.some(slot => slot.id === slotId) || occupied.some(slot => !slot.canUnequip)) return;
  return { key: equipment[anchor], occupied };
}

export function unequipItem(character: PartyCharacter, inventory: Record<string, number>, slotId: string) {
  const group = releasedSlots(character, slotId);
  if (!group) return;
  const returned = (Object.hasOwn(inventory, group.key) ? inventory[group.key] : 0) + 1;
  if (!Number.isSafeInteger(returned)) return;

  const equipment = { ...character.equipment };
  const links = { ...character.equipmentLinks };
  for (const slot of group.occupied) {
    delete equipment[slot.id];
    delete links[slot.id];
  }
  return {
    character: { ...character, equipment, equipmentLinks: links },
    inventory: { ...inventory, [group.key]: returned },
  };
}

export function equipItem(
  character: PartyCharacter, inventory: Record<string, number>,
  definitions: ItemDefinitions, slotId: string, itemKey: string,
) {
  if (!Object.hasOwn(inventory, itemKey) || inventory[itemKey] < 1 || !Object.hasOwn(definitions, itemKey)) return;
  const rule = definitions[itemKey].equipment;
  if (!rule || typeof rule !== 'object' || !('slotTypes' in rule) || !Array.isArray(rule.slotTypes)
    || !('slotCount' in rule) || typeof rule.slotCount !== 'number'
    || !Number.isSafeInteger(rule.slotCount) || rule.slotCount < 1) return;

  const slotTypes = rule.slotTypes;
  const slot = character.equipmentSlots.find(slot => slot.id === slotId);
  if (!slot?.canEquip || !slotTypes.includes(slot.type)) return;

  const occupied = Object.hasOwn(character.equipment ?? {}, slotId);
  const released = occupied ? unequipItem(character, inventory, slotId) : undefined;
  if (occupied && !released) return;
  const equipment = released?.character.equipment ?? { ...character.equipment };
  const links = released?.character.equipmentLinks ?? { ...character.equipmentLinks };
  const nextInventory = released?.inventory ?? { ...inventory };
  const otherSlots = character.equipmentSlots.filter(slot => slot.id !== slotId && slot.canEquip
    && !Object.hasOwn(equipment, slot.id) && slotTypes.includes(slot.type));
  if (otherSlots.length < rule.slotCount - 1) return;

  Object.defineProperty(equipment, slotId, { value: itemKey, enumerable: true, writable: true, configurable: true });
  for (const slot of otherSlots.slice(0, rule.slotCount - 1)) {
    Object.defineProperty(equipment, slot.id, { value: itemKey, enumerable: true, writable: true, configurable: true });
    Object.defineProperty(links, slot.id, { value: slotId, enumerable: true, writable: true, configurable: true });
  }
  if (--nextInventory[itemKey] === 0) delete nextInventory[itemKey];
  return { character: { ...character, equipment, equipmentLinks: links }, inventory: nextInventory };
}
