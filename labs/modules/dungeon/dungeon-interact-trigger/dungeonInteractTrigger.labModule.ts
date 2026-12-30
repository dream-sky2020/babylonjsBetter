import type { LabModule } from '@/labs/kit';
import { setupDungeonInteractTriggerSystem } from './dungeonInteractTrigger.system';
export { dungeonInteractAction } from './dungeonInteractTrigger.system';

export const dungeonInteractTriggerLabModule: LabModule = {
  id: 'dungeon-interact-trigger', dependencies: ['dungeon-interaction'],
  setup: setupDungeonInteractTriggerSystem,
};
