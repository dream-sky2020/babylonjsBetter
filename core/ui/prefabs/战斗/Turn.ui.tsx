import { Frame, prefab, read, type Props } from './hud';
export default function Turn(p: Props) {
  const v = read(p);
  return <Frame view={p} kind="turn">
    <div className="cb-round">回合 <b>{String(v('round')).padStart(2, '0')}</b></div>
    {[0,1].map(i => <div key={i} className="cb-team" data-active={i === Number(v('current'))}>
      <span>{String(v(i ? 'enemy' : 'ally'))}</span>
      <small>{i === Number(v('current')) ? '行动中' : '等待'}</small>
    </div>)}
  </Frame>;
}
// eslint-disable-next-line react-refresh/only-export-components
export const ui = prefab('turn','行动条',620,78,{
  round: ['当前回合',1], ally: ['我方队名','我方'], enemy: ['敌方队名','敌方'], current: ['行动方（0 我方 / 1 敌方）',0],
});
