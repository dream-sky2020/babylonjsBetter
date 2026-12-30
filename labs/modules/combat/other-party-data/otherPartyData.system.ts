import type { LabContext } from '../../../kit/labKit.types.ts';
import { PLAYER_TEAM_ID } from '../../shared/party-data/partyData.memory.ts';
import { OTHER_PARTY_DATA_MEMORY, type OtherPartyData } from './otherPartyData.memory.ts';

export function createOtherPartyDataSystem(context: Pick<LabContext, 'memory' | 'labState'>, render: (value: OtherPartyData) => void) {
  const { data, markChanged, unregister } = OTHER_PARTY_DATA_MEMORY.register(context, render);
  function replace(队伍: OtherPartyData['队伍']) {
    data.replace({ 队伍 });
    render(data.current);
    markChanged();
  }
  function validateId(id: string) {
    if (!id) return '请输入队伍 ID';
    return id === PLAYER_TEAM_ID || data.current.队伍.some(team => team.id === id) ? '队伍 ID 已存在' : '';
  }
  return {
    get current() { return data.current; },
    validateId,
    add(id: string, name: string) {
      const key = id.trim();
      if (validateId(key) || !name.trim()) return;
      replace([...data.current.队伍, { id: key, 名称: name.trim() }]);
    },
    rename(id: string, input: string) {
      const team = data.current.队伍.find(item => item.id === id);
      if (!team) return '';
      const 名称 = input.trim() || team.名称;
      if (名称 !== team.名称) {
        data.replace({ 队伍: data.current.队伍.map(item => item.id === id ? { ...item, 名称 } : item) });
        markChanged();
      }
      return 名称;
    },
    remove(id: string) { replace(data.current.队伍.filter(item => item.id !== id)); },
    dispose: unregister,
  };
}
