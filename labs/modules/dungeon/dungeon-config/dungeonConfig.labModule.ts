import type { LabModule } from '@/labs/kit';
import { setupDungeonConfigSystem } from './dungeonConfig.system';

export const dungeonConfigLabModule: LabModule = {
  id: 'dungeon-config',
  dependencies: ['dungeon-map-loader'],
  setup: setupDungeonConfigSystem,
};
