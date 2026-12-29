import type { LabModule } from '../../../kit/labKit.types.ts';
import { PARTY_DATA_MEMORY } from './partyData.memory.ts';
import { initializeCharacters, type PartyCharacter } from './partyCharacters.ts';
import type { LabSharedDataDefinition } from '../../../kit/shared-memory/LabMemory.ts';
import type { CharacterDefinitions } from '../character-definitions/characterDefinitions.ts';
import type { ItemDefinitions } from '../item-definitions/itemDefinitions.ts';
import { effectiveAttributes } from './effectiveAttributes.ts';
import { LAB_PARTY_DATA } from './partyData.service.ts';

export function createPartyDataLabModule(
  characters: PartyCharacter[] = [],
  inventory: Record<string, number> = { potion: 3, antidote: 1 },
  sources?: { characters: LabSharedDataDefinition<CharacterDefinitions>; items: LabSharedDataDefinition<ItemDefinitions> },
): LabModule {
  return {
    id: PARTY_DATA_MEMORY.key,
    dependencies: sources ? [sources.characters.key, sources.items.key] : [],
    setup(context) {
      const definitions = sources && context.memory.acquire(sources.characters);
      const items = sources && context.memory.acquire(sources.items);
      const initialize = (roster: PartyCharacter[]) => definitions ? initializeCharacters(roster, definitions.current) : roster;
      const panel = context.ui.addPanel(PARTY_DATA_MEMORY.key, PARTY_DATA_MEMORY.label, { category: 'modules' });
      const doc = panel.content.ownerDocument;
      const label = doc.createElement('label');
      label.className = 'lab-field';
      const title = doc.createElement('span');
      title.textContent = '队伍名称';
      const name = doc.createElement('input');
      name.type = 'text';
      const { data, markChanged, unregister } = PARTY_DATA_MEMORY.register(context, saved => {
        name.value = saved.名称;
        if (definitions && saved.characters.some(c => !c.attributes || !c.statuses)) {
          data.replace({ ...saved, characters: initialize(saved.characters) });
        }
      });
      context.services.set(LAB_PARTY_DATA, {
        getAttributes(characterId) {
          const character = data.current.characters.find(c => c.id === characterId);
          return character ? effectiveAttributes(character, items?.current ?? {}) : {};
        },
        replace(value) {
          data.replace(value);
          markChanged();
        },
      });
      data.replace({ ...data.current, sharedInventory: { ...inventory }, characters: initialize(structuredClone(characters)) });
      name.value = data.current.名称;
      const updateName = () => {
        name.value = name.value.trim() || data.current.名称;
        if (name.value === data.current.名称) return;
        data.replace({ ...data.current, 名称: name.value });
        markChanged();
      };
      name.addEventListener('change', updateName);
      label.append(title, name);
      const id = doc.createElement('div');
      id.className = 'lab-field';
      id.textContent = '队伍 ID · ' + data.current.id;
      panel.content.append(id, label);
      const stats = doc.createElement('div');
      let previous: PartyCharacter[] | undefined;
      const refresh = () => {
        const roster = data.current.characters;
        if (previous === roster) return;
        previous = roster;
        const expanded = new Set(Array.from(stats.querySelectorAll('details[open]'), row => row.getAttribute('data-character')));
        stats.replaceChildren(...roster.map(character => {
          const row = doc.createElement('details');
          row.dataset.character = character.id;
          row.open = expanded.has(character.id);
          const summary = doc.createElement('summary');
          summary.textContent = character.name + ' · ' + character.id + ' · 当前属性（含装备）';
          const values = doc.createElement('pre');
          values.style.whiteSpace = 'pre-wrap';
          values.textContent = JSON.stringify(effectiveAttributes(character, items?.current ?? {}), null, 2);
          row.append(summary, values);
          return row;
        }));
      };
      if (sources) { panel.content.append(stats); refresh(); }
      const unsubscribe = sources && context.labState.subscribe(refresh);

      return () => {
        unsubscribe?.();
        name.removeEventListener('change', updateName);
        unregister();
        panel.root.remove();
      };
    },
  };
}

export const partyDataLabModule = createPartyDataLabModule();
