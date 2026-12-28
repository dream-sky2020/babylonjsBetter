import { createLabField, type LabModule } from '@/labs/kit';
import { PLAYER_TEAM_ID } from '../../shared/party-data/partyData.memory.ts';
import { OTHER_PARTY_DATA_MEMORY, type OtherPartyData } from './otherPartyData.memory.ts';

export const otherPartyDataLabModule: LabModule = {
  id: OTHER_PARTY_DATA_MEMORY.key,
  setup(context) {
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
          const previous = data.current.队伍.find(item => item.id === team.id)!;
          input.value = input.value.trim() || previous.名称;
          if (previous.名称 === input.value) return;
          data.replace({ 队伍: data.current.队伍.map(item =>
            item.id === team.id ? { ...item, 名称: input.value } : item) });
          markChanged();
        };
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = '移除';
        remove.title = '移除队伍 ' + team.id + '，回合中的旧 ID 将标为未找到';
        remove.onclick = () => {
          data.replace({ 队伍: data.current.队伍.filter(item => item.id !== team.id) });
          render(data.current);
          markChanged();
        };
        const row = document.createElement('div');
        row.className = 'team-data-row';
        row.append(createLabField(team.id, input), remove);
        rows.append(row);
      }
    }
    const { data, markChanged, unregister } = OTHER_PARTY_DATA_MEMORY.register(context, render);
    render(data.current);
    id.oninput = () => id.setCustomValidity('');
    name.oninput = () => name.setCustomValidity('');
    add.onclick = () => {
      const key = id.value.trim();
      const duplicate = key === PLAYER_TEAM_ID || data.current.队伍.some(team => team.id === key);
      id.setCustomValidity(!key ? '请输入队伍 ID' : duplicate ? '队伍 ID 已存在' : '');
      name.setCustomValidity(name.value.trim() ? '' : '请输入队伍名称');
      if (!id.reportValidity() || !name.reportValidity()) return;
      data.replace({ 队伍: [...data.current.队伍, { id: key, 名称: name.value.trim() }] });
      render(data.current);
      markChanged();
      name.value = id.value = '';
    };
    return () => {
      unregister();
      panel.root.remove();
    };
  },
};
