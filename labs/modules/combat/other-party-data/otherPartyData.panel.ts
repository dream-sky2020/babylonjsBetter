import type { LabContext } from '../../../kit/labKit.types.ts';
import { createLabField } from '@/labs/kit';
import { OTHER_PARTY_DATA_MEMORY, type OtherPartyData } from './otherPartyData.memory.ts';

import type { createOtherPartyDataSystem } from './otherPartyData.system.ts';

export function mountOtherPartyPanel(context: LabContext, system: ReturnType<typeof createOtherPartyDataSystem>) {
  const panel = context.ui.addPanel(OTHER_PARTY_DATA_MEMORY.key, OTHER_PARTY_DATA_MEMORY.label, { category: 'modules' });
  const rows = document.createElement('div');
  const id = document.createElement('input');
  const name = document.createElement('input');
  const add = document.createElement('button');
  add.type = 'button';
  add.textContent = '添加队伍';
  panel.content.append(rows, createLabField('新队伍 ID', id), createLabField('新队伍名称', name), add);

  function render(value: OtherPartyData) {
    rows.replaceChildren();
    for (const team of value.队伍) {
      const input = document.createElement('input');
      input.value = team.名称;
      input.onchange = () => {
        input.value = system.rename(team.id, input.value);
      };
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '移除';
      remove.title = '移除队伍 ' + team.id + '，回合中的旧 ID 将标为未找到';
      remove.onclick = () => system.remove(team.id);
      const row = document.createElement('div');
      row.className = 'team-data-row';
      row.append(createLabField(team.id, input), remove);
      rows.append(row);
    }
  }

  render(system.current);
  id.oninput = () => id.setCustomValidity('');
  name.oninput = () => name.setCustomValidity('');
  add.onclick = () => {
    id.setCustomValidity(system.validateId(id.value.trim()));
    name.setCustomValidity(name.value.trim() ? '' : '请输入队伍名称');
    if (!id.reportValidity() || !name.reportValidity()) return;
    system.add(id.value, name.value);
    name.value = id.value = '';
  };
  return { render, dispose: () => panel.root.remove() };
}
