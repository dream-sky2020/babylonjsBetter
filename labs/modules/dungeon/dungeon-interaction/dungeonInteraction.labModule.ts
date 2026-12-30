import type { LabModule } from '@/labs/kit';
import { setupDungeonInteractionSystem } from './dungeonInteraction.system';
export { DUNGEON_INTERACTION_INPUTS } from './dungeonInteraction.system';

export const dungeonInteractionLabModule: LabModule = {
  id: 'dungeon-interaction', dependencies: ['player-movement', 'dungeon-map-loader', 'dungeon-overhead-view', 'dungeon-map-action-executor'],
  setup: setupDungeonInteractionSystem,
};
