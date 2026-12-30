import type { LabModule } from '@/labs/kit';
import { dungeonAgentInteractionEvent, dungeonAgentsChangedEvent, dungeonAgentsLoadedEvent } from './dungeonAgent.protocol';
import { setupDungeonAgentSystem } from './dungeonAgent.system';

export const dungeonAgentLabModule: LabModule = {
  id: 'dungeon-agent',
  events: [{ definition: dungeonAgentsLoadedEvent, publishes: true }, { definition: dungeonAgentsChangedEvent, publishes: true },
    { definition: dungeonAgentInteractionEvent, publishes: true }],
  dependencies: ['player-movement', 'dungeon-map-loader', 'dungeon-overhead-view'],
  setup: setupDungeonAgentSystem,
};
