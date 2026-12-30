import type { LabModule } from '@/labs/kit';
import { dungeonMapChangedEvent } from './dungeonMapLoader.protocol';
import { setupDungeonMapLoaderSystem } from './dungeonMapLoader.system';

export const dungeonMapLoaderLabModule: LabModule = {
  id: 'dungeon-map-loader',
  events: [{ definition: dungeonMapChangedEvent, publishes: true }],
  dependencies: ['dungeon-libraries'],
  setup: setupDungeonMapLoaderSystem,
};
