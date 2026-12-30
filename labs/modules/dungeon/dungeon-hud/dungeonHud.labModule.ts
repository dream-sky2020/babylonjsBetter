import type { LabModule } from '@/labs/kit';
import { setupDungeonHudSystem } from './dungeonHud.system';

export const dungeonHudLabModule: LabModule = {
  id: 'dungeon-hud', dependencies: ['ui-runtime', 'dungeon-config'],
  setup: setupDungeonHudSystem,
};
