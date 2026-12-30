import type { LabModule } from '@/labs/kit';
import { setupCharacterDefinitionsSystem, CHARACTER_DEFINITIONS } from './characterDefinitions.system';
export { CHARACTER_DEFINITIONS } from './characterDefinitions.system';

export const characterDefinitionsLabModule: LabModule = {
  id: CHARACTER_DEFINITIONS.key,
  setup: setupCharacterDefinitionsSystem,
};
