import type { LabModule } from '@/labs/kit';
import { monsterLibrariesChanged } from '../monsterVisual.protocol';
import { setupMonsterVisualLibrariesSystem } from './monsterVisualLibraries.system';

export const monsterVisualLibrariesLabModule: LabModule = {
  id: 'monster-visual-libraries', events: [{ definition: monsterLibrariesChanged, publishes: true }],
  setup: setupMonsterVisualLibrariesSystem,
};
