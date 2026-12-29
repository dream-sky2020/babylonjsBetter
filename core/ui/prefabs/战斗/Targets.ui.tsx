import { Frame, Meter, prefab, read, type Props } from './hud';
export default function Targets(p: Props) {
  const v = read(p);
  if (p.runtime.mode !== 'edit' && !Number(v('showTargets'))) return null;
  return <Frame view={p} kind="targets">
    {['head','body','tail'].map((id,i) => {
      const hp = Number(v(id));
      return <button data-ui-part="target" data-ui-key={id} key={id} disabled={hp<=0 || Boolean(Number(v('locked')))} aria-pressed={Number(v('target'))===i} onClick={()=>p.onAction?.('combat:target:'+i)}>
        <span data-ui-part="name">{String(v(id+'Name'))}<b data-ui-part="health-value">{hp}</b></span>
        <Meter resource="health" value={hp} max={Number(v(id+'Max'))} color="#ed8b75"/>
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
