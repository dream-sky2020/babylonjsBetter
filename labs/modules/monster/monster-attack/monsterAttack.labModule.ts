import type { LabModule } from '@/labs/kit';
import { setupMonsterAttackSystem } from './monsterAttack.system';

export const monsterAttackLabModule: LabModule = {
  id: 'monster-attack', dependencies: ['monster-visual', 'monster-battlefield'],
  setup: setupMonsterAttackSystem,
};
