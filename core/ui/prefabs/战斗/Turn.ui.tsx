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
  const active = named ? 0 : Number(v('current'));
  return <Frame view={p} kind="turn">
    <div className="cb-round">{named ? '大回合' : '回合'} <b>{String(v('round')).padStart(2, '0')}</b></div>
    {phase && <div className="cb-team cb-phase"><small>当前阶段</small><span>{phase}</span></div>}
    {names.map((name, i) => <div key={i} className="cb-team" data-active={i === active}>
      <small>{named ? (i === 0 ? '当前行动队伍' : '下个行动队伍') : (i === active ? '行动中' : '等待')}</small>
      <span title={name}>{name}</span>
    </div>)}
    {pending && <div className="cb-pending">
      <small>本回合未行动队伍</small>
      <span>{pending}</span>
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
