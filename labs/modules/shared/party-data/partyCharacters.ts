import { parse } from 'smol-toml';
import { isAttributes, type Attributes, type CharacterDefinitions } from '../character-definitions/characterDefinitions.ts';

type SlotRule = { enabled: boolean; level: number };
export type EquipmentSlot = {
  id: string;
  type: string;
  name: string;
  canEquip: boolean;
  canUnequip: boolean;
  canActivate: boolean;
  search: SlotRule;
  steal: SlotRule;
  drop: SlotRule;
  disarm: SlotRule;
};
export type PartyCharacter = {
  id: string;
  name: string;
  attributes?: Attributes;
  statuses?: Attributes;
  equipmentSlots: EquipmentSlot[];
  equipment?: Record<string, string>;
  equipmentLinks?: Record<string, string>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function hasText(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim();
}
function isSlotRule(value: unknown): value is SlotRule {
  return isRecord(value) && typeof value.enabled === 'boolean'
    && typeof value.level === 'number' && Number.isSafeInteger(value.level) && value.level >= 0;
}
function isSlot(value: unknown): value is EquipmentSlot {
  return isRecord(value) && hasText(value.id) && hasText(value.type) && hasText(value.name)
    && typeof value.canEquip === 'boolean' && typeof value.canUnequip === 'boolean'
    && typeof value.canActivate === 'boolean'
    && [value.search, value.steal, value.drop, value.disarm].every(isSlotRule);
}
function hasValidEquipment(character: Record<string, unknown>, slots: EquipmentSlot[]) {
  const { equipment, equipmentLinks } = character;
  const ids = new Set(slots.map(slot => slot.id));
  if (equipment !== undefined && (!isRecord(equipment)
    || !Object.entries(equipment).every(([id, key]) => ids.has(id) && hasText(key)))) return false;
  if (equipmentLinks === undefined) return true;
  if (!isRecord(equipmentLinks) || !isRecord(equipment)) return false;
  return Object.entries(equipmentLinks).every(([id, anchor]) =>
    typeof anchor === 'string' && id !== anchor && Object.hasOwn(equipment, id) && Object.hasOwn(equipment, anchor)
    && !Object.hasOwn(equipmentLinks, anchor) && equipment[id] === equipment[anchor],
  );
}
export function isPartyRoster(value: unknown): value is PartyCharacter[] {
  return Array.isArray(value)
    && value.every(character => isRecord(character) && hasText(character.id) && hasText(character.name)
      && (character.attributes === undefined || isAttributes(character.attributes))
      && (character.statuses === undefined || isAttributes(character.statuses))
      && Array.isArray(character.equipmentSlots) && character.equipmentSlots.every(isSlot)
      && new Set(character.equipmentSlots.map(slot => slot.id)).size === character.equipmentSlots.length
      && hasValidEquipment(character, character.equipmentSlots))
    && new Set(value.map(character => character.id)).size === value.length;
}
export function initializeCharacters(characters: PartyCharacter[], definitions: CharacterDefinitions): PartyCharacter[] {
  return characters.map(character => {
    const definition = Object.hasOwn(definitions, character.id) ? definitions[character.id] : undefined;
    return {
      ...character,
      name: character.name === character.id ? definition?.name ?? character.name : character.name,
      attributes: character.attributes ?? structuredClone(definition?.attributes ?? {}),
      statuses: character.statuses ?? structuredClone(definition?.statuses ?? {}),
    };
  });
}

export function readPartyTeam(source: string, teamId: string) {
  const { teams } = parse(source);
  const team = Array.isArray(teams) ? teams.find(value => isRecord(value) && value.teamId === teamId) : undefined;
  if (!isRecord(team) || !Array.isArray(team.characterIds)) throw new Error('找不到玩家队伍角色列表。');
  const slotTable = isRecord(team.equipmentSlots) ? team.equipmentSlots : {};
  const roster = team.characterIds.map(id => ({
    id, name: id,
    equipmentSlots: typeof id === 'string' && Object.hasOwn(slotTable, id) ? slotTable[id] : [],
  }));
  if (!isPartyRoster(roster)) throw new Error('玩家队伍角色或装备格配置无效。');
  const inventory = team.sharedInventory ?? {};
  if (!isRecord(inventory)) throw new Error('队伍共享库存必须是物品数量表。');
  const sharedInventory: Record<string, number> = {};
  for (const [key, count] of Object.entries(inventory)) {
    if (!key.trim() || typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
      throw new Error('队伍共享库存配置无效：' + key);
    }
    Object.defineProperty(sharedInventory, key, { value: count, enumerable: true, writable: true, configurable: true });
  }
  return { characters: roster, sharedInventory };
}

export function readPartyCharacters(source: string, teamId: string): PartyCharacter[] {
  return readPartyTeam(source, teamId).characters;
}
