import type { LabModule } from '@/labs/kit';
import { setupAttributeDefinitionsSystem, ATTRIBUTE_DEFINITIONS } from './attributeDefinitions.system';
export { ATTRIBUTE_DEFINITIONS } from './attributeDefinitions.system';

export const attributeDefinitionsLabModule: LabModule = {
  id: ATTRIBUTE_DEFINITIONS.key,
  setup: setupAttributeDefinitionsSystem,
};
