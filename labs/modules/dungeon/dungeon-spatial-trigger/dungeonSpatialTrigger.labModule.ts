import type { LabModule } from '@/labs/kit';
import { setupDungeonSpatialTriggerSystem } from './dungeonSpatialTrigger.system';

export const dungeonSpatialTriggerLabModule: LabModule = {
  id: 'dungeon-spatial-trigger', dependencies: ['dungeon-interaction', 'player-movement'],
  setup: setupDungeonSpatialTriggerSystem,
};
