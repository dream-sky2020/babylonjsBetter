import type { LabModule } from '@/labs/kit';
import { setupDungeonEntityVisualLoaderSystem } from './dungeonEntityVisualLoader.system';
export { type DungeonLoadedVisualEntities, DUNGEON_ENTITY_VISUALS } from './dungeonEntityVisualLoader.system';

export const dungeonEntityVisualLoaderLabModule: LabModule = {
  id: 'dungeon-entity-visual-loader', dependencies: ['dungeon-map-loader', 'dungeon-overhead-view'],
  setup: setupDungeonEntityVisualLoaderSystem,
};
