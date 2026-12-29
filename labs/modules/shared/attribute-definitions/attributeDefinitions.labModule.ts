import source from '@/core/combat/test-attributes.toml?raw';
import type { LabModule } from '@/labs/kit';
import { defineLabMemoryType, defineLabSharedData } from '@/labs/kit/shared-memory/LabMemory';
import { isAttributeDefinitions, parseAttributeDefinitions, type AttributeDefinitions } from './attributeDefinitions.ts';

export const ATTRIBUTE_DEFINITIONS = defineLabSharedData({
  key: 'attribute-definitions',
  label: '属性定义',
  type: defineLabMemoryType<AttributeDefinitions>('AttributeDefinitions', isAttributeDefinitions),
  create: () => parseAttributeDefinitions(source),
  inspect: definitions => definitions,
});

export const attributeDefinitionsLabModule: LabModule = {
  id: ATTRIBUTE_DEFINITIONS.key,
  setup(context) {
    const { groups, attributes } = context.memory.acquire(ATTRIBUTE_DEFINITIONS).current;
    const panel = context.ui.addPanel(ATTRIBUTE_DEFINITIONS.key, ATTRIBUTE_DEFINITIONS.label, { category: 'modules' });
    panel.content.textContent = 'test-attributes.toml · ' + Object.keys(groups).length + ' 组 · ' + Object.keys(attributes).length + ' 项属性';
    return () => panel.root.remove();
  },
};
