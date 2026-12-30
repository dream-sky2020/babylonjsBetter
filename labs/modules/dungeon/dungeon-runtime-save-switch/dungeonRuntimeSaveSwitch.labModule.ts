import type { LabModule } from '@/labs/kit';
import { setupDungeonRuntimeSaveSwitchSystem } from './dungeonRuntimeSaveSwitch.system';

export const dungeonRuntimeSaveSwitchLabModule: LabModule = {
  id: 'dungeon-runtime-save-switch',
  dependencies: ['dungeon-obstacle', 'player-movement'],
  setup: setupDungeonRuntimeSaveSwitchSystem,
};
