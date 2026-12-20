import { startCombat } from '../../../../core/combat/index.ts';

const roster = [
  { teamId: 'player', speed: 150, members: [['A','角色 A'], ['B','角色 B'], ['C','角色 C']] },
  { teamId: 'enemy', speed: 100, members: [['spider','蜘蛛'], ['dragon','飞龙'], ['skeleton','骷髅兵']] },
] as const;

export function createTurnSession(enemyFirst = false) {
  const battle = startCombat(roster.map(team => ({
    teamId: team.teamId,
    speed: enemyFirst && team.teamId === 'enemy' ? 200 : team.speed,
    characterIds: team.members.map(([id]) => id),
  })));
  let previous = '战斗开始。';

  // Combat 管理队伍与行动次数。演示只在拥有行动权的队内按名单选人。
  function current() {
    const team = roster.find(t => t.teamId === battle.currentTeamId)!;
    const member = team.members.find(([id]) => battle.getRemainingActions(id, team.teamId) > 0);
    if (!member) throw new Error('当前队伍没有可行动的成员');
    return member;
  }

  function bindings(): Record<string, string | number> {
    const [active, name] = current();
    const data: Record<string, string | number> = {
      'turn.round': battle.round,
      'turn.previous': previous,
      'turn.message': '当前行动：' + name,
      'turn.count': '累计行动 ' + battle.actionCount + ' 次',
    };
    const order: string[] = [];
    for (const teamId of battle.teamOrder) {
      const team = roster.find(t => t.teamId === teamId)!;
      for (const [id, label] of team.members) {
        const n = battle.getActionCounts(id, teamId)!;
        const ready = n.normal + n.extra > 0;
        data[id+'.normal'] = n.normal;
        data[id+'.extra'] = n.extra;
        data[id+'.active'] = Number(id === active);
        data[id+'.status'] = id === active ? '行动中' : ready ? '等待' : '已行动';
        order.push(label);
      }
    }
    data['turn.order'] = order.join('|');
    data['turn.index'] = order.indexOf(name);
    return data;
  }
  return {
    bindings,
    advance() {
      const [id, name] = current();
      if (battle.endAction(id)) previous = name + ' 已结束行动。';
    },
  };
}
