import type { LabModule } from '@/labs/kit';
import { setupDungeonTraversalSystem } from './dungeonTraversal.system';

export const dungeonTraversalLabModule: LabModule = {
  id: 'dungeon-traversal',
  dependencies: ['dungeon-map-loader', 'dungeon-obstacle'],
  setup: setupDungeonTraversalSystem,
};
