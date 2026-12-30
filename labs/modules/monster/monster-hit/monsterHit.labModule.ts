import type { LabModule } from '@/labs/kit';
import { setupMonsterHitSystem } from './monsterHit.system';

export const monsterHitLabModule: LabModule = {
  id: 'monster-hit', dependencies: ['monster-visual', 'monster-battlefield'],
  setup: setupMonsterHitSystem,
};
