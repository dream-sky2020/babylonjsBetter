import type { LabModule } from '@/labs/kit';
import { setupDungeonGridSystem } from './dungeonGrid.system';

export const dungeonGridLabModule: LabModule = {
  id: 'dungeon-grid',
  dependencies: ['dungeon-map-loader'],
  setup: setupDungeonGridSystem,
};
