import { definePersistentLabData } from '../../../kit/shared-memory/definePersistentLabData.ts';

export const TurnPhase = {
  NotStarted: '尚未开始',
  RoundStart: '大回合开始',
  TeamTurnStart: '队伍回合开始',
  TeamActing: '队伍自由行动',
  TeamTurnEnd: '队伍回合结束',
  RoundEnd: '大回合结束',
  Finished: '已结束',
} as const;
export type TurnPhase = keyof typeof TurnPhase;

export type TurnData = {
  phase: TurnPhase;
  round: number;
  turnOrder: string[];
  actedTeams: string[];
  pendingTeams: string[];
  currentTeam: string;
  nextTeam: string;
};

/** A panel edit only changes the position within this round. Never wrap or advance phases. */
export function selectCurrentTeam(turn: TurnData, id: string): TurnData {
  const order = turn.turnOrder;
  const index = order.indexOf(id);
  return {
    ...turn,
    currentTeam: index < 0 ? '' : id,
    nextTeam: index < 0 ? '' : order[index + 1] ?? '',
    actedTeams: index < 0 ? [] : order.slice(0, index),
    pendingTeams: order.slice(index + 1),
  };
}

export function editTeamList(turn: TurnData, key: 'turnOrder' | 'actedTeams' | 'pendingTeams', ids: string[]): TurnData {
  if (key === 'turnOrder') return selectCurrentTeam({ ...turn, turnOrder: ids }, turn.currentTeam);
  const opposite = key === 'actedTeams' ? 'pendingTeams' : 'actedTeams';
  return { ...turn, [key]: ids, [opposite]: turn[opposite].filter(id => !ids.includes(id)) };
}
export const TURN_MANAGER_MEMORY = definePersistentLabData<TurnData>({
  key: 'turn-manager',
  label: '回合管理',
  typeId: 'TurnData',
  defaults: {
    phase: 'NotStarted',
    round: 1,
    turnOrder: [],
    actedTeams: [],
    pendingTeams: [],
    currentTeam: '',
    nextTeam: '',
  },
  // Older panels allowed the same team in both lists. Keep its completed status.
  migrateSaved(saved) {
    const { turnOrder, currentTeam, actedTeams, pendingTeams } = saved;
    const index = Array.isArray(turnOrder) ? turnOrder.indexOf(currentTeam) : -1;
    if (Array.isArray(turnOrder) && index >= 0) saved = { ...saved, nextTeam: turnOrder[index + 1] ?? '' };
    if (!Array.isArray(actedTeams) || !Array.isArray(pendingTeams)) return saved;
    return { ...saved, pendingTeams: pendingTeams.filter(id => !actedTeams.includes(id)) };
  },
  validateFields: value => Object.hasOwn(TurnPhase, value.phase)
    && !value.actedTeams.some(id => value.pendingTeams.includes(id))
    && Number.isSafeInteger(value.round) && value.round >= 1
    && [value.turnOrder, value.actedTeams, value.pendingTeams].every(ids =>
      ids.every(id => typeof id === 'string' && id.trim().length > 0)),
});
