import { createServiceToken } from '../../../../core/system-runtime/ServiceToken.ts';
import type { PartyData } from './partyData.memory.ts';
import type { Attributes } from '../character-definitions/characterDefinitions.ts';

export const LAB_PARTY_DATA = createServiceToken<{
  replace(value: PartyData): void;
  getAttributes(characterId: string): Attributes;
}>('lab.party-data');
