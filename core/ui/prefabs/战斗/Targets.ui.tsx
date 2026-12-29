import {targetsView} from '../../../../config/uiPreviewPresets/scripts/combat/hud.logic';
import { Frame, Meter, prefab, type Props } from './hud';
export default function Targets(p: Props) {
  const {visible,targets} = targetsView(p);
  if (!visible) return null;
  return <Frame view={p} kind="targets">
    {targets.map(({id,hp,name,max,disabled,selected,action}) => {
      return <button data-ui-part="target" data-ui-key={id} key={id} disabled={disabled} aria-pressed={selected} onClick={()=>p.onAction?.(action)}>
        <span data-ui-part="name">{name}<b data-ui-part="health-value">{hp}</b></span>
        <Meter resource="health" value={hp} max={max} color="#ed8b75"/>
      </button>;
    })}
  </Frame>;
}
// eslint-disable-next-line react-refresh/only-export-components
export const ui = prefab('targets','部位目标选择',580,76,{
  headName:['目标一','龙首'],head:['剩余血肉',60],headMax:['上限一',60],
  bodyName:['目标二','躯体'],body:['躯体血肉',100],bodyMax:['上限二',100],
  tailName:['目标三','龙尾'],tail:['龙尾血肉',50],tailMax:['上限三',50],target:['选中序号（从 0 开始）',1],
  showTargets:['显示目标列表 (0/1)',1], locked:['锁定选择 (0/1)',0],
});
