import type { LabModule } from '@/labs/kit';
import { setupMonsterDeathSystem } from './monsterDeath.system';

export const monsterDeathLabModule: LabModule = {
  id: 'monster-death', dependencies: ['monster-visual', 'monster-battlefield'],
  setup: setupMonsterDeathSystem,
};
