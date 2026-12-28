import type { LabModule } from '../../../kit/labKit.types.ts';
import { PARTY_DATA_MEMORY } from './partyData.memory.ts';

export const partyDataLabModule: LabModule = {
  id: PARTY_DATA_MEMORY.key,
  setup(context) {
    const panel = context.ui.addPanel(PARTY_DATA_MEMORY.key, PARTY_DATA_MEMORY.label, { category: 'modules' });
    const doc = panel.content.ownerDocument;
    const label = doc.createElement('label');
    label.className = 'lab-field';
    const title = doc.createElement('span');
    title.textContent = '队伍名称';
    const name = doc.createElement('input');
    name.type = 'text';
    const { data, markChanged, unregister } = PARTY_DATA_MEMORY.register(context, saved => { name.value = saved.名称; });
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

    return () => {
      name.removeEventListener('change', updateName);
      unregister();
      panel.root.remove();
    };
  },
};
