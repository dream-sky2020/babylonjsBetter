import type { LabModule } from '@/labs/kit';
import { setupDungeonRuntimeSystem } from './dungeonRuntime.system';

export const dungeonRuntimeLabModule: LabModule = {
  id: 'dungeon-runtime',
  dependencies: ['dungeon-map-loader'],
  setup: setupDungeonRuntimeSystem,
};
