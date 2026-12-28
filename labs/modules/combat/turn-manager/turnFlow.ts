import { selectCurrentTeam, type TurnData } from './turnManager.memory.ts';

/** One manual step. Keep the configured order intact even if a team was removed. */
export function advancePhase(turn: TurnData, roster: ReadonlySet<string>): TurnData {
  if (turn.phase === 'Finished') return turn;
  const order = turn.turnOrder.filter(id => roster.has(id));
  const index = turn.turnOrder.indexOf(turn.currentTeam);
  const following = turn.turnOrder.slice(index + 1).find(id => roster.has(id));

  function endRound(): TurnData {
    return { ...turn, phase: 'RoundEnd', currentTeam: '', nextTeam: '', actedTeams: order, pendingTeams: [] };
  }

  function teamPhase(id: string, phase: 'TeamTurnStart' | 'TeamActing' | 'TeamTurnEnd'): TurnData {
    const selected = selectCurrentTeam({ ...turn, turnOrder: order }, id);
    if (phase === 'TeamTurnEnd') selected.actedTeams.push(id);
    return { ...selected, phase, turnOrder: turn.turnOrder };
  }

  switch (turn.phase) {
    case 'NotStarted':
    case 'RoundEnd':
      return {
        ...turn, phase: 'RoundStart', round: turn.round + Number(turn.phase === 'RoundEnd'),
        currentTeam: '', nextTeam: '', actedTeams: [], pendingTeams: order,
      };
    case 'RoundStart':
      return order.length ? teamPhase(order[0], 'TeamTurnStart') : endRound();
    case 'TeamTurnStart':
    case 'TeamActing':
      if (order.includes(turn.currentTeam)) {
        return teamPhase(turn.currentTeam, turn.phase === 'TeamTurnStart' ? 'TeamActing' : 'TeamTurnEnd');
      }
      // A manual phase edit or a roster change can leave no active team.
      return following ? teamPhase(following, 'TeamTurnStart') : endRound();
    case 'TeamTurnEnd':
      return following ? teamPhase(following, 'TeamTurnStart') : endRound();
  }
}
