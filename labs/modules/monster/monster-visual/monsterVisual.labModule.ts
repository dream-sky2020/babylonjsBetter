import type { LabModule } from '@/labs/kit';
import { monsterVisualActionChanged } from '../monsterVisual.protocol';
import { setupMonsterVisualSystem } from './monsterVisual.system';

export const monsterVisualLabModule: LabModule = {
  id: 'monster-visual', dependencies: ['monster-visual-libraries', 'monster-battlefield'],
  events: [{ definition: monsterVisualActionChanged, publishes: true }],
  setup: setupMonsterVisualSystem,
};
