import { UIScript, Input, Expose } from '@/core/ui-script';
type Turn = {
  round: number;
  phase: string;
  currentTeam: string;
  nextTeam: string;
  pendingTeams: readonly string[];
};
export default class TurnManager extends UIScript {
  @Input({ optional: true }) turn?: Turn;
  @Input() roster: readonly { id: string; 名称: string }[] = [];
  @Input() phases: Record<string, string> = {};
  @Expose() display(turn: Turn) {
    this.turn = turn;
  }
  bindings() {
    const value = this.turn;
    if (!value) return {};
    const teamName = (id: string) =>
      id ? this.roster.find((team) => team.id === id)?.名称 || '未找到队伍' : '无';
    return {
      'turn.round': String(value.round).padStart(2, '0'),
      'turn.phase': this.phases[value.phase] ?? value.phase,
      'turn.currentTeamName': teamName(value.currentTeam),
      'turn.nextTeamName': teamName(value.nextTeam),
      'turn.pendingTeamNames': value.pendingTeams.map(teamName).join(' → ') || '无',
    };
  }
}
