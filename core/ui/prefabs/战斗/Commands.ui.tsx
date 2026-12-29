import {commandsView} from '../../../../config/uiPreviewPresets/scripts/combat/hud.logic';
import { Frame, prefab, read, type Props } from './hud';

export default function Commands(p: Props) {
  const {buttons,back,label,confirmDisabled,confirmAction} = commandsView(p);
  const v = read(p);
  return <Frame view={p} kind="commands">
    <div data-ui-part="commands" className="cb-list" role="group" aria-label={label}
      onKeyDown={event => { if (event.key === 'Escape' && back) p.onAction?.(back); }}>
      {buttons.map(({key,selected,disabled,action,title,cost}) => {
        return <button data-ui-part="command" data-ui-key={key} key={key} aria-pressed={selected} disabled={disabled}
          onClick={() => p.onAction?.(action)}>
          <span data-ui-part="indicator" aria-hidden="true">{selected ? '▶' : ''}</span>
          <span data-ui-part="label">{title}</span>
          <small data-ui-part="cost">{cost}</small>
        </button>;
      })}
    </div>
    <div data-ui-part="confirmation" className="cb-confirm">
      <strong data-ui-part="subject">{String(v('subject'))}</strong>
      <span data-ui-part="detail">{String(v('detail'))}</span>
      <button data-ui-part="confirm" disabled={confirmDisabled} onClick={()=>p.onAction?.(confirmAction)}>{String(v('confirm'))}</button>
    </div>
  </Frame>;
}
// eslint-disable-next-line react-refresh/only-export-components
export const ui = prefab('commands','行动选择',818,188,{
  menu:['菜单 (main / skills / items)','main'], selected:['选中项 ID','attack'],
  attack:['攻击','攻击'],skills:['技能','技能'],items:['物品','物品'],guard:['防御','防御'],escape:['逃跑','逃跑'],back:['返回','返回'],
  sword:['技能一','斩击'],swordCost:['说明一','近战'],swordReady:['可用一 (0/1)',1],
  thrust:['技能二','突刺'],thrustCost:['说明二','穿透'],thrustReady:['可用二 (0/1)',1],
  fire:['技能三','火球术'],fireCost:['说明三','油脂 10'],fireReady:['可用三 (0/1)',1],
  potion:['物品一','治疗药水'],potionCost:['数量一','剩余 3'],potionReady:['药水可用 (0/1)',1],
  bottle:['物品二','油脂瓶'],bottleCost:['数量二','剩余 2'],bottleReady:['油脂瓶可用 (0/1)',0],
  subject:['行动目标','攻击 · 躯体'],detail:['说明','普通攻击选中的部位。'],confirm:['确认按钮','确认行动'],
  locked:['锁定选择 (0/1)',0],canConfirm:['允许确认 (0/1)',1],
});
