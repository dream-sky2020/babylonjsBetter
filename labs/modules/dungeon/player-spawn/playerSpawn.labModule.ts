import type { LabModule } from '@/labs/kit';
import { setupPlayerSpawnSystem } from './playerSpawn.system';

export const playerSpawnLabModule: LabModule = {
  id: 'player-spawn',
  dependencies: ['dungeon-map-loader'],
  setup: setupPlayerSpawnSystem,
};
