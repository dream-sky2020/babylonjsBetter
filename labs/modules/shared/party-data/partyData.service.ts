import { createServiceToken } from '../../../../core/system-runtime/ServiceToken.ts';
import type { PartyData } from './partyData.memory.ts';
import type { Attributes } from '../character-definitions/characterDefinitions.ts';

export type PartyDataService = {
  replace(value: PartyData): void;
  getAttributes(characterId: string): Attributes;
};

export const LAB_PARTY_DATA = createServiceToken<PartyDataService>('lab.party-data');
