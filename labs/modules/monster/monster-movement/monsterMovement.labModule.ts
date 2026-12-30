import type { LabModule } from '@/labs/kit';
import { setupMonsterMovementSystem } from './monsterMovement.system';

export const monsterMovementLabModule: LabModule = {
  id: 'monster-movement', dependencies: ['monster-visual', 'monster-battlefield'],
  setup: setupMonsterMovementSystem,
};
