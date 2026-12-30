import type { LabModule } from '@/labs/kit';
import { setupDungeonMinimapSystem } from './dungeonMinimap.system';

export const dungeonMinimapLabModule: LabModule = {
  id: 'dungeon-minimap',
  dependencies: ['dungeon-traversal', 'ui-runtime'],
  setup: setupDungeonMinimapSystem,
};
