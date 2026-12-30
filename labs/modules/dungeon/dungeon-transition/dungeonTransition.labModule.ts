import type { LabModule } from '@/labs/kit';
import { setupDungeonTransitionSystem } from './dungeonTransition.system';

export const dungeonTransitionLabModule: LabModule = {
  id: 'dungeon-transition',
  dependencies: ['dungeon-interaction', 'dungeon-interact-trigger', 'dungeon-spatial-trigger', 'player-movement', 'dungeon-map-loader', 'dungeon-libraries', 'dungeon-overhead-view'],
  setup: setupDungeonTransitionSystem,
};
