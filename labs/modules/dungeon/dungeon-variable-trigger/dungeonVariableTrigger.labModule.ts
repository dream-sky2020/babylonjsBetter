import type { LabModule } from '@/labs/kit';
import { dungeonVariableChangedEvent } from '../dungeon-map-action-executor/dungeonMapActionExecutor.labModule';
import { setupDungeonVariableTriggerSystem } from './dungeonVariableTrigger.system';

export const dungeonVariableTriggerLabModule: LabModule = {
  id: 'dungeon-variable-trigger', dependencies: ['dungeon-interaction', 'dungeon-map-action-executor', 'dungeon-map-loader'],
  events: [{ definition: dungeonVariableChangedEvent }],
  setup: setupDungeonVariableTriggerSystem,
};
