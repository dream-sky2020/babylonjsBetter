import { Frame, Meter, prefab, read, type Props } from './hud';
export default function Player(p: Props) {
  const v = read(p);
  const max = Number(v('flesh'));
  const hp = Math.max(0, max - Number(v('loss')));
  return <Frame view={p} kind="player">
    <div className="cb-face">{String(v('portraitText'))}</div>
    <div className="cb-vitals">
      <div><strong>{String(v('name'))}</strong><small>{String(v('status'))}</small></div>
      <div>血肉 <b>{hp} / {max}</b></div><Meter value={hp} max={max} color="#69ad71"/>
      <div>油脂 <b>{Number(v('grease'))} / {Number(v('capacity'))}</b></div>
      <Meter value={Number(v('grease'))} max={Number(v('capacity'))} color="#6599cc"/>
      <div className="cb-count">普通行动 {Number(v('normal'))}<span>额外行动 {Number(v('extra'))}</span></div>
    </div>
  </Frame>;
}
// eslint-disable-next-line react-refresh/only-export-components
export const ui = prefab('player','玩家状态卡',390,188,{
  portraitText:['头像占位文字','头像'],
  name:['角色名','角色 A'],status:['状态','正常'], flesh:['血肉总量',100],loss:['血肉损失',18],grease:['油脂',20],capacity:['油脂上限',20],normal:['普通行动',1],extra:['额外行动',1],
});
