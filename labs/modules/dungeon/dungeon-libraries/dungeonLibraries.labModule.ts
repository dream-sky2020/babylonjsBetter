import type { LabModule } from '@/labs/kit';
import { setupDungeonLibrariesSystem } from './dungeonLibraries.system';

export const dungeonLibrariesLabModule: LabModule = {
  id: 'dungeon-libraries',
  setup: setupDungeonLibrariesSystem,
};
