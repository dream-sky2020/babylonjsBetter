import { createPartyDataSystem } from './partyData.system.ts';
import { mountPartyDataPanel } from './partyData.panel.ts';
import type { LabModule } from '../../../kit/labKit.types.ts';
import { PARTY_DATA_MEMORY } from './partyData.memory.ts';
import type { PartyCharacter } from './partyCharacters.ts';
import type { LabSharedDataDefinition } from '../../../kit/shared-memory/LabMemory.ts';
import type { CharacterDefinitions } from '../character-definitions/characterDefinitions.ts';
import type { ItemDefinitions } from '../item-definitions/itemDefinitions.ts';

export function createPartyDataLabModule(
  characters: PartyCharacter[] = [],
  inventory: Record<string, number> = { potion: 3, antidote: 1 },
  sources?: { characters: LabSharedDataDefinition<CharacterDefinitions>; items: LabSharedDataDefinition<ItemDefinitions> },
): LabModule {
  return {
    id: PARTY_DATA_MEMORY.key,
    dependencies: sources ? [sources.characters.key, sources.items.key] : [],
    setup(context) {
      let panel: ReturnType<typeof mountPartyDataPanel> | undefined;
      const system = createPartyDataSystem(context, characters, inventory, sources, name => panel?.restore(name));
      panel = mountPartyDataPanel(context, system, !!sources);
      return () => {
        panel?.dispose();
        system.dispose();
      };
    },
  };
}

export const partyDataLabModule = createPartyDataLabModule();
