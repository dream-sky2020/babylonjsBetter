import type { LabModule } from '@/labs/kit';
import { setupMonsterDistanceStripesSystem } from './monsterDistanceStripes.system';

export const monsterDistanceStripesLabModule: LabModule = {
  id: 'monster-distance-stripes', dependencies: ['monster-visual', 'monster-battlefield', 'monster-visual-libraries'],
  setup: setupMonsterDistanceStripesSystem,
};
