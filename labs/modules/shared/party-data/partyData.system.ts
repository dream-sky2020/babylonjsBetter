import type { LabContext } from '../../../kit/labKit.types.ts';
import { PARTY_DATA_MEMORY } from './partyData.memory.ts';
import { initializeCharacters, type PartyCharacter } from './partyCharacters.ts';
import type { LabSharedDataDefinition } from '../../../kit/shared-memory/LabMemory.ts';
import type { CharacterDefinitions } from '../character-definitions/characterDefinitions.ts';
import type { ItemDefinitions } from '../item-definitions/itemDefinitions.ts';
import { effectiveAttributes } from './effectiveAttributes.ts';
import { LAB_PARTY_DATA, type PartyDataService } from './partyData.service.ts';

export function createPartyDataSystem(
  context: LabContext,
  characters: PartyCharacter[],
  inventory: Record<string, number>,
  sources?: { characters: LabSharedDataDefinition<CharacterDefinitions>; items: LabSharedDataDefinition<ItemDefinitions> },
  onRestore: (name: string) => void = () => {},
) {
  const definitions = sources && context.memory.acquire(sources.characters);
  const items = sources && context.memory.acquire(sources.items);
  const initialize = (roster: PartyCharacter[]) => definitions ? initializeCharacters(roster, definitions.current) : roster;
  const { data, markChanged, unregister } = PARTY_DATA_MEMORY.register(context, saved => {
    onRestore(saved.名称);
    if (definitions && saved.characters.some(c => !c.attributes || !c.statuses)) {
      data.replace({ ...saved, characters: initialize(saved.characters) });
    }
  });
  const service: PartyDataService = {
    getAttributes(characterId) {
      const character = data.current.characters.find(c => c.id === characterId);
      return character ? effectiveAttributes(character, items?.current ?? {}) : {};
    },
    replace(value) {
      data.replace(value);
      markChanged();
    },
  };
  context.services.set(LAB_PARTY_DATA, service);
  data.replace({ ...data.current, sharedInventory: { ...inventory }, characters: initialize(structuredClone(characters)) });

  return {
    get current() { return data.current; },
    getAttributes: service.getAttributes,
    rename(input: string) {
      const name = input.trim();
      if (name && name !== data.current.名称) service.replace({ ...data.current, 名称: name });
      return data.current.名称;
    },
    dispose: unregister,
  };
}
