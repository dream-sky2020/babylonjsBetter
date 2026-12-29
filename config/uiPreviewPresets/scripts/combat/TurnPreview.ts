import { UIPreviewScript, Action } from '@/core/ui-script';
import type TurnManager from './TurnManager.ts';
export default class TurnPreview extends UIPreviewScript<TurnManager> {
  onPrepare() {
    this.provideInputs({
      roster: [
        { id: 'A', 名称: '远征小队' },
        { id: 'B', 名称: '守卫' },
      ],
      turn: { round: 1, phase: '行动中', currentTeam: 'A', nextTeam: 'B', pendingTeams: ['B'] },
    });
  }
  @Action({ label: '切换行动队伍' }) advance() {
    const t = this.target.turn!;
    this.target.display({
      ...t,
      round: t.round + Number(t.currentTeam === 'B'),
      currentTeam: t.nextTeam,
      nextTeam: t.currentTeam,
      pendingTeams: t.currentTeam === 'B' ? ['B'] : [],
    });
  }
}
