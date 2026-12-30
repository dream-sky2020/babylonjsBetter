import type { LabContext } from '../../../kit/labKit.types.ts';
import { PARTY_DATA_MEMORY } from '../../shared/party-data/partyData.memory.ts';
import { OTHER_PARTY_DATA_MEMORY } from '../other-party-data/otherPartyData.memory.ts';
import { advancePhase } from './turnFlow.ts';
import { selectCurrentTeam, TURN_MANAGER_MEMORY, type TurnPhase, type TurnData } from './turnManager.memory.ts';

export type TurnManagerSystem = ReturnType<typeof createTurnManagerSystem>;

export function createTurnManagerSystem(context: Pick<LabContext, 'memory' | 'labState'>) {
  const player = context.memory.acquire(PARTY_DATA_MEMORY);
  const others = context.memory.acquire(OTHER_PARTY_DATA_MEMORY);
  const teams = () => [player.current, ...others.current.队伍];
  const listeners = new Set<(turn: TurnData) => void>();
  function notify(value: TurnData) {
    for (const listener of listeners) listener(value);
  }
  const { data, unregister } = TURN_MANAGER_MEMORY.register(context, notify);
  const initialIds = teams().map(team => team.id);
  data.replace({ ...data.current, turnOrder: initialIds, pendingTeams: [...initialIds] });
  let lastPlayer = player.current;
  let lastOthers = others.current;
  const unsubscribe = context.labState.subscribe(() => {
    if (lastPlayer === player.current && lastOthers === others.current) return;
    lastPlayer = player.current;
    lastOthers = others.current;
    notify(data.current);
  });

  function replace(next: TurnData) {
    notify(data.replace(next));
  }

  function canAdvance() {
    const { phase, round } = data.current;
    return phase !== 'Finished' && !(phase === 'RoundEnd' && round === Number.MAX_SAFE_INTEGER);
  }

  return {
    teams,
    get current() { return data.current; },
    subscribe(listener: (turn: TurnData) => void) {
      listeners.add(listener);
      listener(data.current);
      return () => listeners.delete(listener);
    },
    replace,
    canAdvance,
    nextPhase() {
      if (canAdvance()) replace(advancePhase(data.current, new Set(teams().map(team => team.id))));
    },
    setPhase(phase: TurnPhase) { replace({ ...data.current, phase }); },
    setRound(round: number) {
      if (Number.isSafeInteger(round) && round >= 1) replace({ ...data.current, round });
      else notify(data.current);
    },
    selectTeam(id: string) { replace(selectCurrentTeam(data.current, id)); },
    dispose() {
      listeners.clear();
      unsubscribe();
      unregister();
    },
  };
}
