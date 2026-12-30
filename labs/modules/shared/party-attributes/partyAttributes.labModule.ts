import { createPartyAttributesSystem } from './partyAttributes.system';
import { ATTRIBUTE_DEFINITIONS } from '../attribute-definitions/attributeDefinitions.labModule';
import type { LabModule } from '@/labs/kit';
import { PARTY_DATA_MEMORY } from '../party-data/partyData.memory';

export const partyAttributesLabModule: LabModule = {
  id: 'party-attributes',
  dependencies: ['ui-runtime', ATTRIBUTE_DEFINITIONS.key, PARTY_DATA_MEMORY.key],
  setup: createPartyAttributesSystem,
};
