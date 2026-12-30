import type { LabModule } from '@/labs/kit';
import { monsterBattlefieldChanged, monsterSelectionChanged } from '../monsterVisual.protocol';
import { setupMonsterBattlefieldSystem } from './monsterBattlefield.system';

export const monsterBattlefieldLabModule: LabModule = {
  id: 'monster-battlefield', dependencies: ['monster-visual-libraries'],
  events: [{ definition: monsterBattlefieldChanged, publishes: true }, { definition: monsterSelectionChanged, publishes: true }],
  setup: setupMonsterBattlefieldSystem,
};
