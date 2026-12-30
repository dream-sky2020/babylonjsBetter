import type { LabModule } from '@/labs/kit';
import { setupItemDefinitionsSystem, ITEM_DEFINITIONS } from './itemDefinitions.system';
export { ITEM_DEFINITIONS } from './itemDefinitions.system';

export const itemDefinitionsLabModule: LabModule = {
  id: ITEM_DEFINITIONS.key,
  setup: setupItemDefinitionsSystem,
};
