import type { LabModule } from '@/labs/kit';
import { dungeonVariableChangedEvent } from './dungeonMapActionExecutor.protocol';
import { setupDungeonMapActionExecutorSystem } from './dungeonMapActionExecutor.system';
export { DUNGEON_MAP_ACTION_EXECUTOR, dungeonVariableChangedEvent, type DungeonMapActionContext } from './dungeonMapActionExecutor.system';

export const dungeonMapActionExecutorLabModule: LabModule = {
  id: 'dungeon-map-action-executor',
  dependencies: ['dungeon-map-loader', 'dungeon-overhead-view', 'message-bar', 'dungeon-visual-object-control'],
  events: [{ definition: dungeonVariableChangedEvent, publishes: true }],
  setup: setupDungeonMapActionExecutorSystem,
};
