import { Frame, prefab, read, type Props } from './hud';

export default function Order(p: Props) {
  const v = read(p);
  const current = Number(v('index'));
  return <Frame view={p} kind="order">
    <b>第 {Number(v('round'))} 回合</b>
    {String(v('order')).split('|').map((name,i) =>
      <span key={i} aria-current={current === i ? 'step' : undefined} className={i < current ? 'cb-done' : ''}>
        {current === i ? '▶ ' : ''}{name}
      </span>)}
  </Frame>;
}
// eslint-disable-next-line react-refresh/only-export-components
export const ui = prefab('order','行动顺序',1232,72,{
  round:['回合',1], order:['成员（用 | 分隔）','角色 A|角色 B|角色 C|蜘蛛|飞龙|骷髅兵'],index:['当前序号（从 0 开始）',0],
});
