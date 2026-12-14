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
    title.textContent = '名称';
    const name = doc.createElement('input');
    name.type = 'text';
    const { data, unregister } = PARTY_DATA_MEMORY.register(context, saved => { name.value = saved.名称; });
    name.value = data.current.名称;
    const updateName = () => {
      if (name.value !== data.current.名称) data.replace({ ...data.current, 名称: name.value });
    };
    name.addEventListener('change', updateName);
    label.append(title, name);
    panel.content.append(label);

    return () => {
      name.removeEventListener('change', updateName);
      unregister();
      panel.root.remove();
    };
  },
};
