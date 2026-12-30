import { createPartyEquipmentSystem } from './partyEquipment.system';
import { ATTRIBUTE_DEFINITIONS } from '../attribute-definitions/attributeDefinitions.labModule';
import { ITEM_DEFINITIONS } from '../item-definitions/itemDefinitions.labModule';
import type { LabModule } from '@/labs/kit';
import { PARTY_DATA_MEMORY } from '../party-data/partyData.memory';

export const partyEquipmentLabModule: LabModule = {
  id: 'party-equipment',
  dependencies: ['ui-runtime', ATTRIBUTE_DEFINITIONS.key, PARTY_DATA_MEMORY.key, ITEM_DEFINITIONS.key],
  setup: createPartyEquipmentSystem,
};
