import type { LabContext } from '../../../kit/labKit.types.ts';
import { PARTY_DATA_MEMORY } from './partyData.memory.ts';
import { type PartyCharacter } from './partyCharacters.ts';

import type { createPartyDataSystem } from './partyData.system.ts';

export function mountPartyDataPanel(context: LabContext, data: ReturnType<typeof createPartyDataSystem>, showStats: boolean) {
  const panel = context.ui.addPanel(PARTY_DATA_MEMORY.key, PARTY_DATA_MEMORY.label, { category: 'modules' });
  const doc = panel.content.ownerDocument;
  const label = doc.createElement('label');
  label.className = 'lab-field';
  const title = doc.createElement('span');
  title.textContent = '队伍名称';
  const name = doc.createElement('input');
  name.type = 'text';
  name.value = data.current.名称;
  const updateName = () => { name.value = data.rename(name.value); };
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
      values.textContent = JSON.stringify(data.getAttributes(character.id), null, 2);
      row.append(summary, values);
      return row;
    }));
  };
  if (showStats) { panel.content.append(stats); refresh(); }
  const unsubscribe = showStats && context.labState.subscribe(refresh);

  return {
    restore(value: string) { name.value = value; },
    dispose() {
      if (unsubscribe) unsubscribe();
      name.removeEventListener('change', updateName);
      panel.root.remove();
    },
  };
}
