import {
  visibleAttributes,
  type AttributeDefinitions,
} from '../../../../labs/modules/shared/attribute-definitions/attributeDefinitions.ts';
import {
  readAttribute,
  type Attributes,
} from '../../../../labs/modules/shared/character-definitions/characterDefinitions.ts';
import type { PartyCharacter } from '../../../../labs/modules/shared/party-data/partyCharacters.ts';

type AttributeRow = { id: string; name: string; value: string };
type AttributeGroup = { id: string; name: string; rows: AttributeRow[] };
export type AttributePage = 'general' | 'combat';

export function attributeBindings(
  characters: readonly PartyCharacter[],
  selectedId: string,
  getAttributes: (id: string) => Attributes,
  definitions: AttributeDefinitions,
  page: AttributePage = 'general',
) {
  const selected = characters.find((character) => character.id === selectedId) ?? characters[0];
  const sections = { general: new Map<string, AttributeGroup>(), combat: new Map<string, AttributeGroup>() };
  if (selected) {
    const values = getAttributes(selected.id);
    for (const { id, name, group, path, section, showWhenZero } of visibleAttributes(definitions)) {
      const value = readAttribute(values, ...path);
      if (!showWhenZero && value === 0) continue;
      const groups = sections[section];
      let entry = groups.get(group);
      if (!entry) {
        entry = { id: group, name: definitions.groups[group].name, rows: [] };
        groups.set(group, entry);
      }
      const prefix = entry.name + '·';
      const label = name.startsWith(prefix) ? name.slice(prefix.length) : name;
      entry.rows.push({ id, name: label, value: String(Number(value.toPrecision(12))) });
    }
  }
  return {
    selectedId: selected?.id ?? '',
    bindings: {
      'attributes.characters': characters.map(({ id, name }) => ({ id, name, selected: id === selected?.id })),
      'attributes.character': selected?.name ?? '队伍暂无角色',
      'attributes.general': Array.from(sections.general.values(), (group) => ({
        ...group,
        inset: group.rows.length <= 4 ? 19 : 0,
      })),
      'attributes.combat': Array.from(sections.combat.values()),
      'attributes.generalActive': page === 'general',
      'attributes.combatActive': page === 'combat',
      'attributes.generalEmpty': page === 'general' && !sections.general.size,
      'attributes.combatEmpty': page === 'combat' && !sections.combat.size,
    },
  };
}
