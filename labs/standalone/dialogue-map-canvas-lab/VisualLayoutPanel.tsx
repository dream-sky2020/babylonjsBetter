import {useState} from 'react';
import {modes,references,repivot,round,type Layout,type Pair,type Placement,type Stage} from '@/core/dialogue-visuals/layout';

export function ArtField({name,value,change,step=.01}:{name:string;value:number;change:(v:number)=>void;step?:number}) {
  const [text,type]=useState<string>();
  return <label>{name}<input aria-label={name} type="number" step={step} value={text??round(value)}
    onChange={e=>{type(e.target.value);if(Number.isFinite(e.target.valueAsNumber))change(e.target.valueAsNumber);}}
    onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}} onBlur={()=>type(undefined)}/></label>;
}
export const bands={portrait:'竖屏',narrow:'窄屏',standard:'标准',ultrawide:'超宽屏'};
const labels={referenceHeight:'参考区域高度',referenceWidth:'参考区域宽度',viewportHeight:'画面高度',viewportWidth:'画面宽度',designPixels:'设计像素 · 高度',native:'原图倍率'};
const region={stage:'演出舞台',viewport:'整个画面',safeArea:'安全区',dialogueArea:'对话框外',custom:'自定义'};
function PairFields({label,value,change,step=.01}:{label:string;value:Pair;change:(p:Pair)=>void;step?:number}){
  return <div className="dp-values">
    <ArtField name={label+' X'} value={value[0]} change={v=>change([v,value[1]])} step={step}/>
    <ArtField name={label+' Y'} value={value[1]} change={v=>change([value[0],v])} step={step}/>
  </div>;
}
function PointPicker({label,points={},value,position,bind,save}:{
  label:string;points?:Stage['points'];value?:string|null;position:Pair;
  bind:(name:string|null)=>void;save:(name:string,p:Pair|null)=>void;
}){
  const [text,setText]=useState('');
  const name=text.trim();
  const active=value && Object.hasOwn(points,value)?points[value]:null;
  return <details open={value&&!active?true:undefined}>
    <summary>{label} · {value||'手动'}</summary>
    <select aria-label={label} value={active?value!:''} onChange={e=>bind(e.target.value||null)}>
      <option value="">手动坐标</option>
      {Object.entries(points).map(([k,v])=>v && <option key={k} value={k}>{k}</option>)}
    </select>
    {value && !active && <small role="alert">缺少「{value}」，已使用手动坐标。<button onClick={()=>bind(null)}>解除引用</button></small>}
    {active && <><PairFields label={label} value={active} change={v=>save(value!,v)}/>
      <button onClick={()=>save(value!,null)}>删除定位点</button></>}
    <div className="dp-values"><input aria-label={label+'名称'} placeholder="新定位点名称" value={text} onChange={e=>setText(e.target.value)}/>
      <button disabled={!name||name==='__proto__'||(Object.hasOwn(points,name)&&!!points[name])} onClick={()=>{save(name,position);setText('');}}>记录当前位置</button></div>
  </details>;
}
export function VisualLayoutPanel({p,update,reset,variant,setVariant,overridden,stage,updateStage}:{
  p:Placement;update:(patch:Layout)=>void;reset:()=>void;variant:boolean;setVariant:(yes:boolean)=>void;
  overridden:boolean;stage?:Stage;updateStage:(patch:Stage)=>void;
}) {
  const auto=stage?.autoLayout;
  const limits=p.layout.constraints??{};
  const rect=p.layout.rect??[0,0,1,1];
  const design=stage?.referenceSize??{width:1920,height:1080};
  return <>
    <label>写入范围<select aria-label="写入范围" value={variant?'variant':'base'} onChange={e=>setVariant(e.target.value==='variant')}>
      <option value="base">基础布局</option><option value="variant">仅{bands[p.band]}布局</option>
    </select></label>
    {overridden && <><small>{bands[p.band]}有独立覆盖，覆盖项优先于基础布局。</small>
      <button onClick={reset}>清除{bands[p.band]}覆盖</button></>}
    <PointPicker label="舞台定位点" points={stage?.points} position={p.anchor} value={p.layout.anchorPoint}
      bind={anchorPoint=>update({anchorPoint,...(!anchorPoint?{anchor:p.anchor}:{})})}
      save={(name,value)=>updateStage({points:{[name]:value}})}/>
    {p.namedAnchor && <small>拖动人物可微调偏移，拖动绿色锚点将解除舞台绑定。</small>}
    <PointPicker label="立绘定位点" points={p.layout.points} position={p.pivot} value={p.layout.pivotPoint}
      bind={pivotPoint=>update({pivotPoint,...(!pivotPoint?{pivot:p.pivot}:{})})}
      save={(name,value)=>update({points:{[name]:value},...(value?{pivotPoint:name}:{pivotPoint:null,pivot:p.pivot})})}/>
    <details>
      <summary>多人自动布局 · {auto?'开启':'关闭'}</summary>
      <label>全场排列<select aria-label="全场排列" value={auto?auto.mode??'auto':'off'} onChange={e=>{
        const mode=e.target.value as 'auto'|'grid'|'row'|'column'|'off';
        updateStage({autoLayout:mode==='off'?null:{mode}});
      }}>
        <option value="off">关闭</option><option value="auto">自适应</option><option value="row">横排</option>
        <option value="column">纵排</option><option value="grid">网格</option>
      </select></label>
      {auto && <>
        <label>排列区域<select aria-label="排列区域" value={auto.reference??'safeArea'} onChange={e=>updateStage({autoLayout:{reference:e.target.value as typeof auto.reference}})}>
          {(['safeArea','viewport','stage','dialogueArea'] as const).map(r=><option key={r} value={r}>{region[r]}</option>)}
        </select></label>
        <div className="dp-values">{['左','上','宽','高'].map((name,i)=>
          <ArtField key={name} name={'区域'+name} value={(auto.rect??[0,0,1,1])[i]} change={v=>{
            const rect=[...(auto.rect??[0,0,1,1])] as [number,number,number,number];
            rect[i]=v;updateStage({autoLayout:{rect}});
          }}/>)}</div>
        {auto.mode==='grid'&&<ArtField name="每行人数" value={auto.columns??2} step={1} change={columns=>updateStage({autoLayout:{columns}})}/>}
        <ArtField name="间距 px" value={auto.gap??24} step={1} change={gap=>updateStage({autoLayout:{gap}})}/>
        <label><input type="checkbox" checked={p.layout.order!==null} onChange={e=>update({order:e.target.checked?0:null})}/>当前角色参与排列</label>
        {p.slot && <><ArtField name="排列顺序" value={p.layout.order??0} step={1} change={order=>update({order})}/>
          <small>格内对齐，拖动角色微调偏移。排列和间距对全场生效。</small></>}
      </>}
    </details>
    {!p.slot && <label>参考区域<select aria-label="参考区域" value={p.layout.reference??'stage'} onChange={e=>update({reference:e.target.value as Layout['reference']})}>
      {references.map(r=><option key={r} value={r}>{region[r]}</option>)}
    </select></label>}
    {!p.slot && p.layout.reference==='custom' && <div className="dp-values">{['左','上','宽','高'].map((name,i)=>
      <ArtField key={name} name={name} value={rect[i]} change={v=>{const next=rect.slice() as typeof rect;next[i]=v;update({rect:next});}}/>)}</div>}
    <PairFields label="锚点" value={p.anchor} change={anchor=>update({anchor,...(p.namedAnchor?{anchorPoint:null}:{})})}/>
    <PairFields label="轴心" value={p.pivot} change={pivot=>update(repivot(p,pivot))}/>
    <PairFields label="偏移" value={p.offset} change={offset=>update({offset})} step={1}/>
    <label>尺寸<select aria-label="尺寸模式" value={p.mode} onChange={e=>{
      const mode=e.target.value as typeof p.mode;
      update({size:{mode,value:round(p.height/p.bases[mode])}});
    }}>{modes.map(m=><option key={m} value={m}>{labels[m]}</option>)}</select></label>
    <ArtField name={p.mode==='designPixels'?'高度 px':'尺寸倍率'} step={p.mode==='designPixels'?1:.01} value={p.value} change={value=>update({size:{value}})}/>
    {p.conflict && <small role="alert">尺寸限制冲突，优先满足最大尺寸。</small>}
    <details><summary>尺寸与可见性限制</summary>
      <small>宽高均为画面比例，1 表示 100%。</small>
      {(['minWidth','maxWidth','minHeight','maxHeight'] as const).map((key,i)=>
        <label key={key}><input type="checkbox" checked={limits[key]!=null} onChange={e=>update({constraints:{[key]:e.target.checked?(i%2?1:.1):null}})}/>
          {['最小宽','最大宽','最小高','最大高'][i]}
          {limits[key]!=null&&<input type="number" step=".01" min=".001" value={limits[key]} onChange={e=>update({constraints:{[key]:e.target.valueAsNumber}})}/>}
        </label>)}
      <label><input type="checkbox" checked={!!limits.keepPivotVisible} onChange={e=>update({constraints:{keepPivotVisible:e.target.checked}})}/>轴心保持可见</label>
      {limits.keepPivotVisible&&<ArtField name="安全边距" value={limits.pivotSafeMargin??0} change={pivotSafeMargin=>update({constraints:{pivotSafeMargin}})}/>}
    </details>
    <details><summary>演出舞台 · 所有角色与比例</summary>
      <div className="dp-values">{(['width','height'] as const).map(k=><ArtField key={k} name={k==='width'?'设计宽':'设计高'} value={design[k]} step={1} change={v=>updateStage({referenceSize:{...design,[k]:v}})}/>)}</div>
      <label>适配<select value={stage?.fit??'contain'} onChange={e=>updateStage({fit:e.target.value as Stage['fit']})}>
        <option value="contain">完整</option><option value="cover">铺满</option><option value="width">按宽</option><option value="height">按高</option>
      </select></label>
      <PairFields label="舞台" value={stage?.anchor??[.5,.5]} change={anchor=>updateStage({anchor})}/>
      <small>安全区内边距 · 画面比例</small>
      <div className="dp-values">{(stage?.safeInsets??[.05,.05,.05,.05]).map((v,i)=>
        <ArtField key={i} name={['上','右','下','左'][i]} value={v} change={x=>{
          const safeInsets=[...(stage?.safeInsets??[.05,.05,.05,.05])] as [number,number,number,number];
          safeInsets[i]=x;
          updateStage({safeInsets});
        }}/>)}</div>
      <small>宽高比分界 · 竖屏 / 窄屏 / 标准 / 超宽屏</small>
      {(stage?.breakpoints??[1,1.5,2]).map((v,i)=><ArtField key={i} name={'分界 '+(i+1)} value={v} change={x=>{
        const breakpoints=[...(stage?.breakpoints??[1,1.5,2])] as [number,number,number];breakpoints[i]=x;updateStage({breakpoints});
      }}/>)}
    </details>
  </>;
}
