import type { LabModule } from '@/labs/kit';
import { setupMonsterLayoutDebugSystem } from './monsterLayoutDebug.system';

export const monsterLayoutDebugLabModule: LabModule = {
  id: 'monster-layout-debug', dependencies: ['monster-visual'],
  setup: setupMonsterLayoutDebugSystem,
};
