import {playerView} from '../../../../config/uiPreviewPresets/scripts/combat/hud.logic';
import { Frame, Meter, prefab, read, type Props } from './hud';
export default function Player(p: Props) {
  const {max,hp} = playerView(p);
  const v = read(p);
  return <Frame view={p} kind="player">
    <div data-ui-part="portrait" className="cb-face">{String(v('portraitText'))}</div>
    <div data-ui-part="vitals" className="cb-vitals">
      <div data-ui-part="identity"><strong data-ui-part="name">{String(v('name'))}</strong><small data-ui-part="status">{String(v('status'))}</small></div>
      <div data-ui-part="health">血肉 <b data-ui-part="health-value">{hp} / {max}</b></div><Meter resource="health" value={hp} max={max} color="#69ad71"/>
      <div data-ui-part="grease">油脂 <b data-ui-part="grease-value">{Number(v('grease'))} / {Number(v('capacity'))}</b></div>
      <Meter resource="grease" value={Number(v('grease'))} max={Number(v('capacity'))} color="#6599cc"/>
      <div data-ui-part="actions" className="cb-count">普通行动 {Number(v('normal'))}<span data-ui-part="extra-actions">额外行动 {Number(v('extra'))}</span></div>
    </div>
  </Frame>;
}
// eslint-disable-next-line react-refresh/only-export-components
export const ui = prefab('player','玩家状态卡',390,188,{
  portraitText:['头像占位文字','头像'],
  name:['角色名','角色 A'],status:['状态','正常'], flesh:['血肉总量',100],loss:['血肉损失',18],grease:['油脂',20],capacity:['油脂上限',20],normal:['普通行动',1],extra:['额外行动',1],
});
