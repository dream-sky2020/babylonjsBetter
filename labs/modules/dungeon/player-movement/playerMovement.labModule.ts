import type { LabModule } from '@/labs/kit';
import { setupPlayerMovementSystem } from './playerMovement.system';

export const playerMovementLabModule: LabModule = {
  id: 'player-movement',
  dependencies: ['dungeon-map-loader', 'dungeon-movement'],
  setup: setupPlayerMovementSystem,
};
