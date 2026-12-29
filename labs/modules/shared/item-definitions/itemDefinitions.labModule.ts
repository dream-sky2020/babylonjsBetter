import source from '@/core/combat/test-items.toml?raw';
import type { LabModule } from '@/labs/kit';
import { defineLabMemoryType, defineLabSharedData } from '@/labs/kit/shared-memory/LabMemory';
import { isItemDefinitions, parseItemDefinitions, type ItemDefinitions } from './itemDefinitions.ts';

export const ITEM_DEFINITIONS = defineLabSharedData({
  key: 'item-definitions',
  label: '物品定义',
  type: defineLabMemoryType<ItemDefinitions>('ItemDefinitions', isItemDefinitions),
  create: () => parseItemDefinitions(source),
  inspect: items => items,
});

export const itemDefinitionsLabModule: LabModule = {
  id: ITEM_DEFINITIONS.key,
  setup(context) {
    const items = context.memory.acquire(ITEM_DEFINITIONS).current;
    const panel = context.ui.addPanel(ITEM_DEFINITIONS.key, ITEM_DEFINITIONS.label, { category: 'modules' });
    panel.content.textContent = 'test-items.toml · ' + Object.keys(items).length + ' 种物品';
    return () => panel.root.remove();
  },
};
