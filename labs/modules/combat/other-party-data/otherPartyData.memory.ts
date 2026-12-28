import { definePersistentLabData } from '../../../kit/shared-memory/definePersistentLabData.ts';
import { PLAYER_TEAM_ID, type TeamIdentity } from '../../shared/party-data/partyData.memory.ts';

export type OtherPartyData = { 队伍: TeamIdentity[] };

export const OTHER_PARTY_DATA_MEMORY = definePersistentLabData<OtherPartyData>({
  key: 'other-party-data',
  label: '其他队伍数据',
  typeId: 'OtherPartyData',
  defaults: {
    队伍: [
      { id: 'enemy', 名称: '敌方队伍' },
      { id: 'neutral', 名称: '中立队伍' },
      { id: 'ally', 名称: '友方队伍' },
    ],
  },
  migrateSaved: saved => !Object.hasOwn(saved, '队伍') && typeof saved.名称 === 'string'
    ? { 队伍: [{ id: 'enemy', 名称: saved.名称.trim() || '敌方队伍' }] } : saved,
  validateFields({ 队伍 }) {
    const ids = new Set([PLAYER_TEAM_ID]);
    for (const team of 队伍) {
      if (!team || typeof team.id !== 'string' || !team.id || team.id.trim() !== team.id
        || ids.has(team.id) || typeof team.名称 !== 'string' || !team.名称.trim()) return false;
      ids.add(team.id);
    }
    return true;
  },
});
