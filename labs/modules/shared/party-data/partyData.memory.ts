import { definePersistentLabData } from '../../../kit/shared-memory/definePersistentLabData.ts';

export const PLAYER_TEAM_ID = 'player';
export type TeamIdentity = { id: string; 名称: string };

export const PARTY_DATA_MEMORY = definePersistentLabData({
  key: 'party-data',
  label: '队伍数据',
  typeId: 'PartyData',
  // 要用文本定义数据时，用下面任意一种 source 替换 defaults。
  // JSON：
  // source: { format: 'json', text: '{"名称":"party-data","队员":[],"仓库":{"金币":0}}' },
  //
  // TOML：
  // source: {
  //   format: 'toml',
  //   text: `
  // "名称" = "party-data"
  // "队员" = []
  //
  // ["仓库"]
  // "金币" = 0
  // `,
  // },
  defaults: { id: PLAYER_TEAM_ID, 名称: '玩家队伍' },
  validateFields: team => team.id === PLAYER_TEAM_ID,
});

export type PartyData = Readonly<ReturnType<typeof PARTY_DATA_MEMORY.create>>;
