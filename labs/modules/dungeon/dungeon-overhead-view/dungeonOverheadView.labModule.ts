import type { LabModule } from '@/labs/kit';
import { setupDungeonOverheadViewSystem } from './dungeonOverheadView.system';

export const dungeonOverheadViewLabModule: LabModule = {
  id: 'dungeon-overhead-view',
  dependencies: ['dungeon-map-loader', 'dungeon-player-camera', 'player-movement', 'dungeon-grid', 'dungeon-traversal', 'dungeon-movement', 'dungeon-obstacle'],
  setup: setupDungeonOverheadViewSystem,
};
