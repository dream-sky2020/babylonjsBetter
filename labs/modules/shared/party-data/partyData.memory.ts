import { definePersistentLabData } from '../../../kit/shared-memory/definePersistentLabData.ts';
import { isPartyRoster, type PartyCharacter } from './partyCharacters.ts';

export const PLAYER_TEAM_ID = 'player';
export type TeamIdentity = { id: string; 名称: string };

export const PARTY_DATA_MEMORY = definePersistentLabData({
  key: 'party-data',
  label: '队伍数据',
  typeId: 'PartyData',
  // 默认字段会在读档时递归补齐，物品键不能作为必填字段。
  defaults: { id: PLAYER_TEAM_ID, 名称: '玩家队伍', sharedInventory: {} as Record<string, number>, characters: [] as PartyCharacter[] },
  validateFields: team => team.id === PLAYER_TEAM_ID && isPartyRoster(team.characters) && Object.entries(team.sharedInventory).every(
    ([key, count]) => key.trim().length > 0 && Number.isSafeInteger(count) && count >= 0,
  ),
});

export type PartyData = Readonly<ReturnType<typeof PARTY_DATA_MEMORY.create>>;
