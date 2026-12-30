import type { LabModule } from '@/labs/kit';
import { setupPlayerAppearanceSystem } from './playerAppearance.system';

export const playerAppearanceLabModule: LabModule = {
  id: 'player-appearance',
  dependencies: ['dungeon-map-loader', 'dungeon-overhead-view', 'dungeon-player-camera'],
  setup: setupPlayerAppearanceSystem,
};
