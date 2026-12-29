import source from '@/core/combat/test-characters.toml?raw';
import type { LabModule } from '@/labs/kit';
import { defineLabMemoryType, defineLabSharedData } from '@/labs/kit/shared-memory/LabMemory';
import { isCharacterDefinitions, parseCharacterDefinitions, type CharacterDefinitions } from './characterDefinitions.ts';

export const CHARACTER_DEFINITIONS = defineLabSharedData({
  key: 'character-definitions',
  label: '角色定义',
  type: defineLabMemoryType<CharacterDefinitions>('CharacterDefinitions', isCharacterDefinitions),
  create: () => parseCharacterDefinitions(source),
  inspect: characters => characters,
});

export const characterDefinitionsLabModule: LabModule = {
  id: CHARACTER_DEFINITIONS.key,
  setup(context) {
    const characters = context.memory.acquire(CHARACTER_DEFINITIONS).current;
    const panel = context.ui.addPanel(CHARACTER_DEFINITIONS.key, CHARACTER_DEFINITIONS.label, { category: 'modules' });
    panel.content.textContent = 'test-characters.toml · ' + Object.keys(characters).length + ' 名角色';
    return () => panel.root.remove();
  },
};
