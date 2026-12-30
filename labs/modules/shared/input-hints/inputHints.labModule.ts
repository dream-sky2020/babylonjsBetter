import type { LabModule } from '@/labs/kit';
import { setupInputHintsSystem } from './inputHints.system';

export const inputHintsLabModule: LabModule = {
  id: 'input-hints',
  dependencies: ['ui-runtime'],
  setup: setupInputHintsSystem,
};
