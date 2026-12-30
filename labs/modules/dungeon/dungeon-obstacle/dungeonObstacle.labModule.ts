import type { LabModule } from '@/labs/kit';
import { setupDungeonObstacleSystem } from './dungeonObstacle.system';

export const dungeonObstacleLabModule: LabModule = {
  id: 'dungeon-obstacle',
  dependencies: ['dungeon-map-loader'],
  setup: setupDungeonObstacleSystem,
};
