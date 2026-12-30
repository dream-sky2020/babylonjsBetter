import type { LabModule } from '@/labs/kit';
import { setupDungeonContactResponseDebugSystem } from './dungeonContactResponseDebug.system';

export const dungeonContactResponseDebugLabModule: LabModule = {
  id: 'dungeon-contact-response-debug',
  dependencies: ['player-movement', 'dungeon-traversal', 'dungeon-overhead-view'],
  setup: setupDungeonContactResponseDebugSystem,
};
