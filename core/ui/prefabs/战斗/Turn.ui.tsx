import { Frame, prefab, read, type Props } from './hud';

export default function Turn(p: Props) {
  const v = read(p);
  const phase = String(v('phase') ?? '');
  const current = String(v('currentTeamName') ?? '');
  const next = String(v('nextTeamName') ?? '');
  const pending = String(v('pendingTeamNames') ?? '');
  // Keep the original two-side layout for existing presets without team names.
  const named = Boolean(current || next);
  const names = named ? [current || '无', next || '无'] : [String(v('ally')), String(v('enemy'))];
  const roles = named ? ['current-team', 'next-team'] : ['ally', 'enemy'];
  const active = named ? 0 : Number(v('current'));
  return <Frame view={p} kind="turn">
    <div className="cb-round" data-ui-part="round">{named ? '大回合' : '回合'} <b data-ui-part="round-number">{String(v('round')).padStart(2, '0')}</b></div>
    {phase && <div className="cb-team cb-phase" data-ui-part="phase"><small data-ui-part="phase-label">当前阶段</small><span data-ui-part="phase-value">{phase}</span></div>}
    {names.map((name, i) => <div key={roles[i]} className="cb-team" data-ui-part={roles[i]} data-ui-key={roles[i]} data-active={i === active}>
      <small data-ui-part="team-label">{named ? (i === 0 ? '当前行动队伍' : '下个行动队伍') : (i === active ? '行动中' : '等待')}</small>
      <span data-ui-part="team-name" title={name}>{name}</span>
    </div>)}
    {pending && <div className="cb-pending" data-ui-part="pending-teams">
      <small data-ui-part="pending-label">本回合未行动队伍</small>
      <span data-ui-part="pending-list">{pending}</span>
    </div>}
  </Frame>;
}
// eslint-disable-next-line react-refresh/only-export-components
export const ui = prefab('turn','行动条',620,78,{
  round: ['当前大回合',1], phase: ['当前阶段',''],
  currentTeamName: ['当前行动队伍',''], nextTeamName: ['下个行动队伍',''],
  pendingTeamNames: ['本回合未行动队伍',''],
  ally: ['我方队名','我方'], enemy: ['敌方队名','敌方'], current: ['行动方（0 我方 / 1 敌方）',0],
});
