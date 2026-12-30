import { mountDefinitionSummary } from '../definitionSummary.panel';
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

export const setupItemDefinitionsSystem: LabModule['setup'] = context => {
  const items = context.memory.acquire(ITEM_DEFINITIONS).current;
  return mountDefinitionSummary(context.ui, ITEM_DEFINITIONS, 'test-items.toml · ' + Object.keys(items).length + ' 种物品');
};
