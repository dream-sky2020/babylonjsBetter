import { editTeamList, type TurnData } from './turnManager.memory.ts';

export type TeamList = 'turnOrder' | 'actedTeams' | 'pendingTeams';

export function canDrop(from: TeamList, to: TeamList) {
  return (from === 'turnOrder') === (to === 'turnOrder');
}

/** The insertion gap is measured before removing the dragged row. */
export function moveTeam(turn: TurnData, from: TeamList, index: number, to: TeamList, gap: number) {
  const id = turn[from][index];
  if (!id || !canDrop(from, to) || gap < 0 || gap > turn[to].length) return turn;
  const ids = [...turn[to]];
  if (from === to) {
    if (gap === index || gap === index + 1) return turn;
    ids.splice(index, 1);
    if (gap > index) gap--;
  }
  ids.splice(gap, 0, id);
  return editTeamList(turn, to, ids);
}
