import type { LabModule } from '@/labs/kit';
import { setupDungeonMovementSystem } from './dungeonMovement.system';

export const dungeonMovementLabModule: LabModule = {
  id: 'dungeon-movement',
  dependencies: ['dungeon-map-loader', 'dungeon-traversal'],
  setup: setupDungeonMovementSystem,
};
