import {category,editLayout,resolveArt,repivot,round,merge,type View,type ImageSize,type Placement,type Stage,type Layout} from '@/core/dialogue-visuals/layout';
import type {DialogueCharacterArt} from '@/core/dialogue-map/dialogueMap.types';
import {ArtField,VisualLayoutPanel,bands} from './VisualLayoutPanel';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { DialogueEditorDocument } from '@/core/dialogue-map/dialogueMap.types';
import { isDialogueVisuals } from '@/core/dialogue-map/dialogueVisuals';
import { loadDialoguePortraitImage } from '@/core/dialogue-preview/dialoguePortraitDrawing';
import { artworkPatch, lineAt, mergeArt, type Art, type Scene, type previewArtwork, type WriteArt } from './previewArtwork';

export type ArtController = ReturnType<typeof previewArtwork>;
type Box = {left:number;top:number;width:number;height:number};
function illustrationBox(a:Art,w:number,h:number):Box {
  const scale=a.scale??1;
  return {left:((a.position?.x??.5)-scale/2)*w,top:((a.position?.y??.5)-scale/2)*h,width:w*scale,height:h*scale};
}
export function useArtwork(scene:Scene|undefined, controller:React.RefObject<ArtController|undefined>,
  doc:DialogueEditorDocument, write:WriteArt,view:View,editing:boolean) {
  const {width,height}=view;
  const stage=scene?.frame.stage;
  const [variant,setVariant]=useState(false);
  const [selection,select]=useState<string>();
  const [draft,setDraft]=useState<{scene:Scene;id:string;art:Art}>();
  const [source,setSource]=useState<string>();
  const [message,notify]=useState('');
  const [sizes,setSizes]=useState<Record<string,ImageSize>>({});
  const drag=useRef<{x:number;y:number;art:Art;id:string;kind:string;placement?:Placement;view:View;zoom:number;distance:number;cx:number;cy:number;pointer:number;scene?:Scene;latest?:Art}|undefined>(undefined);
  const [menu,showMenu]=useState<{x:number;y:number}>();
  const layers=new Map<string,Art>();
  if (scene?.frame.illustration) layers.set('',scene.frame.illustration);
  for(const [id,art] of Object.entries(scene?.frame.characters??{}).sort((a,b)=>a[1].zIndex-b[1].zIndex)) layers.set(id,art);
  const id=selection!==undefined && layers.has(selection)?selection:[...layers.keys()].at(-1)??'';
  const original=layers.get(id);
  const modified=!!draft && draft.scene===scene && draft.id===id;
  const art=modified?draft.art:original;
  if (art) layers.set(id,art);
  const origin=scene?.origins.get(id);
  const different=origin && (origin.nodeId!==scene?.current.nodeId || origin.lineId!==scene?.current.lineId);
  const scope=JSON.stringify([scene?.current,id,origin]);
  const images=JSON.stringify([...layers.values()].filter(a=>'zIndex' in a && !a.crop).map(a=>a.src));
  useEffect(()=>{
    if (!editing || typeof Image==='undefined') return;
    let active=true;
    for(const src of JSON.parse(images) as string[]) void loadDialoguePortraitImage(src).then(image=>{
      if(active && image) setSizes(old=>({...old,[src]:{width:image.naturalWidth,height:image.naturalHeight}}));
    });
    return ()=>{active=false;};
  },[images,editing]);
  function reset(){
    drag.current=undefined;setSource(undefined);controller.current?.preview(id);setDraft(undefined);notify('');showMenu(undefined);
  }
  function choose(key:string){
    if(key!==id) {reset();setSource(undefined);}
    select(key);
  }
  function change(next:Art,key=id) {
    if (!scene || !isDialogueVisuals(key?{characters:{[key]:next}}:{illustration:next})) return;
    if (drag.current) {
      if(drag.current.scene!==scene)return;
      drag.current.latest=next;
      setDraft({scene,id:key,art:next});controller.current?.preview(key,next);notify('');
    } else commit(key,next);
  }
  function commit(key:string,next:Art){
    if(!scene)return;
    const before=key?scene.frame.characters[key]:scene.frame.illustration;
    if(!before || JSON.stringify(next)===JSON.stringify(before))return;
    const target=source===scope && key===id && different ? origin : scene.current;
    const line=target && lineAt(doc,target);
    if(!target || !line) return;
    const visuals=mergeArt(line.visuals,artworkPatch(scene,key,next));
    if(!isDialogueVisuals(visuals)) return;
    write(target,visuals);
    line.visuals=visuals;
    controller.current?.refresh();
    setDraft(undefined);notify('已写入草稿 · '+target.nodeId+' / '+target.lineId);
  }
  // Drawing order may differ from the stable entrance order used for equal ranks.
  const cast={...scene?.frame.characters};
  if(art && 'zIndex' in art)cast[id]=art;
  const resolve=(a:DialogueCharacterArt,v:View,base=false)=>{
    const key=Object.keys(cast).find(k=>cast[k]===a)??id;
    const item=base?{...a,variants:undefined}:a;
    return resolveArt(item,v,a.crop??sizes[a.src]??{width:700,height:1000},stage,{...cast,[key]:item},key);
  };
  const rect=(a:Art,v:View)=>'zIndex' in a?resolve(a,v):illustrationBox(a,v.width,v.height);
  const position=(a:Art)=>a.position??{x:.5,y:.5};
  const modify=(a:DialogueCharacterArt,p:Placement,patch:Layout,key=id)=>
    change(editLayout(a,variant?p.band:undefined,patch),key);
  function move(a:Art,x:number,y:number,key=id,v=view) {
    if('zIndex' in a){
      const p=resolve(a,v,!variant);
      modify(a,p,p.namedAnchor||p.slot?{offset:[round(p.offset[0]+x/p.unit),round(p.offset[1]+y/p.unit)]}:{anchor:[round(p.anchor[0]+x/p.reference.width),round(p.anchor[1]+y/p.reference.height)]},key);
    } else change({...a,position:{x:round(position(a).x+x/v.width),y:round(position(a).y+y/v.height)}},key);
  }
  function start(e:PointerEvent<HTMLDivElement>,key:string,item:Art,v:View) {
    if(e.button!==0 || drag.current)return;
    e.preventDefault();e.stopPropagation();showMenu(undefined);
    if (e.altKey && art) {key=id;item=art;}
    choose(key);
    const handle=e.target as HTMLElement;
    e.currentTarget.querySelector<HTMLElement>('.dp-box')?.focus({preventScroll:true});e.currentTarget.setPointerCapture(e.pointerId);
    const r=e.currentTarget.closest('.dp-art')!.getBoundingClientRect();
    const zoom=r.width/v.width;
    const placement='zIndex' in item?resolve(item,v,!variant):undefined;
    const cx=r.left+(placement?.px??position(item).x*v.width)*zoom;
    const cy=r.top+(placement?.py??position(item).y*v.height)*zoom;
    drag.current={pointer:e.pointerId,scene,x:e.clientX,y:e.clientY,art:item,id:key,view:v,zoom,placement,
      kind:handle.dataset.handle??'move',cx,cy,distance:Math.max(1,Math.hypot(e.clientX-cx,e.clientY-cy))};
  }
  function update(e:PointerEvent) {
    const d=drag.current;
    if(!d || e.pointerId!==d.pointer)return;
    let x=(e.clientX-d.x)/d.zoom,y=(e.clientY-d.y)/d.zoom;
    if(e.shiftKey){if(Math.abs(x)>Math.abs(y))y=0;else x=0;}
    const p=d.placement;
    if(d.kind==='resize'){
      const factor=Math.hypot(e.clientX-d.cx,e.clientY-d.cy)/d.distance;
      if(p && 'zIndex' in d.art)modify(d.art,p,{size:{value:Math.max(.0001,round(p.height/p.basis*factor))}},d.id);
      else change({...d.art,scale:Math.max(.01,round((d.art.scale??1)*factor))},d.id);
    } else if(p && d.kind==='pivot' && 'zIndex' in d.art){
      modify(d.art,p,repivot(p,[round(p.pivot[0]+x/p.width),round(p.pivot[1]+y/p.height)]),d.id);
    } else if(p && d.kind==='anchor' && 'zIndex' in d.art){
      modify(d.art,p,{...(p.namedAnchor?{anchorPoint:null}:{}),anchor:[round(p.anchor[0]+x/p.reference.width),round(p.anchor[1]+y/p.reference.height)],
        offset:[round(p.offset[0]-x/p.unit*(1-(p.slot?p.width/p.reference.width:0))),round(p.offset[1]-y/p.unit*(1-(p.slot?p.height/p.reference.height:0)))]},d.id);
    } else move(d.art,x,y,d.id,d.view);
  }
  function updateStage(patch:Stage){
    if(!scene)return;
    const line=lineAt(doc,scene.current);
    if(!line)return;
    const visuals={...line.visuals,stage:merge(line.visuals?.stage??{},patch)};
    if(!isDialogueVisuals(visuals))return;
    write(scene.current,visuals);line.visuals=visuals;controller.current?.refresh();
    notify('舞台已写入草稿 · '+scene.current.nodeId+' / '+scene.current.lineId);
  }
  function finish(e:PointerEvent,cancel=false){
    const d=drag.current;
    if(!d || e.pointerId!==d.pointer)return;
    if(!cancel && (d.latest || e.clientX!==d.x || e.clientY!==d.y))update(e);
    drag.current=undefined;
    setDraft(undefined);
    if(d.scene!==scene)return;
    if(cancel)controller.current?.preview(d.id);
    else if(d.latest)commit(d.id,d.latest);
  }
  function nudge(key:string,shift:boolean) {
    if(!editing || !art || !['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(key))return false;
    const step=shift?10:1;
    move(art,key==='ArrowLeft'?-step:key==='ArrowRight'?step:0,key==='ArrowUp'?-step:key==='ArrowDown'?step:0);
    return true;
  }
  const bounds=art && rect(art,view);
  const placement=art && 'zIndex' in art?resolve(art,view,!variant):undefined;
  const overflow=bounds && [['左',-bounds.left],['上',-bounds.top],['右',bounds.left+bounds.width-width],['下',bounds.top+bounds.height-height]]
    .filter(([,n])=>Number(n)>.5).map(([side,n])=>side+' '+Math.round(Number(n))+' px').join(' · ');
  const replace=()=>{
    const src=window.prompt('项目图片资源路径',art?.src);
    if(art && src?.trim()) change('zIndex' in art?{...art,src:src.trim(),crop:null}:{...art,src:src.trim()});
  };
  const overlay=(v:View)=>editing && <div className="dp-art" onPointerDown={()=>showMenu(undefined)}>
    {[...layers].map(([key,item])=>{
      const p='zIndex' in item?resolve(item,v):undefined;
      const {left,top,width:w,height:h}=p??rect(item,v);
      const selected=id===key;
      const ref=p?.reference;
      return <div key={key} className="dp-art-group" onPointerDown={e=>start(e,key,item,v)}
        onLostPointerCapture={e=>finish(e,true)}
        onContextMenu={e=>{e.preventDefault();choose(key);showMenu({x:e.clientX,y:e.clientY});}}>
        {selected && ref && <div className="dp-reference" style={{left:ref.left,top:ref.top,width:ref.width,height:ref.height}}/>}
        <div className="dp-box" tabIndex={0} aria-label={key||'CG'} data-selected={selected} style={{left,top,width:w,height:h}}>
          <span>{key||'CG'}</span>
          {selected && ['0','100%'].flatMap(x=>['0','100%'].map(y=><i key={x+y} data-handle="resize" style={{left:x,top:y}}/>))}
        </div>
        {selected && p && <>
          <svg className="dp-link"><line x1={p.ax} x2={p.px} y1={p.ay} y2={p.py} stroke="#ffd67a" strokeDasharray="5 4" vectorEffect="non-scaling-stroke"/></svg>
          <b data-handle="anchor" title="锚点 · 拖动保持构图" style={{left:p.ax,top:p.ay}}/>
          <b data-handle="pivot" title="轴心 · 拖动保持构图" style={{left:p.px,top:p.py}}/>
        </>}
      </div>;
    })}
  </div>;
  const actions=art && <>
    {'zIndex' in art && <><button onClick={()=>change({...art,zIndex:art.zIndex+1})}>上移一层</button>
      <button onClick={()=>change({...art,zIndex:art.zIndex-1})}>下移一层</button></>}
    <button onClick={replace}>替换图片</button>
  </>;
  const context=editing && menu && <div className="dp-menu" style={{left:Math.min(menu.x,window.innerWidth-150),top:Math.min(menu.y,window.innerHeight-150)}} onClick={()=>showMenu(undefined)}>{actions}</div>;
  const inspector=editing && <div className="dp-settings">
    <strong>演出图层 · {layers.size}</strong>
    {!art ? <small>当前对白没有可编辑的立绘或 CG。</small> : <>
      <select aria-label="演出图层" value={id} onChange={e=>choose(e.target.value)}>
        {[...layers.keys()].reverse().map(k=><option value={k} key={k}>{k||'背景 CG'}</option>)}
      </select>
      <small>{art.src}</small>
      {placement && 'zIndex' in art && <>
        <small>{width} × {height} · {bands[category(view,stage)]}</small>
        <VisualLayoutPanel key={id} p={placement} stage={stage} variant={variant} setVariant={setVariant}
          updateStage={updateStage} overridden={!!art.variants?.[placement.band]}
          update={patch=>modify(art,placement,patch)}
          reset={()=>change({...art,variants:{...art.variants,[placement.band]:null}})}/>
      </>}
      <div className="dp-values" key={id}>
        {!placement && <>
        <ArtField name="X" value={position(art).x} change={x=>change({...art,position:{...position(art),x}})}/>
        <ArtField name="Y" value={position(art).y} change={y=>change({...art,position:{...position(art),y}})}/>
        <ArtField name="缩放" value={art.scale??1} change={scale=>change({...art,scale})}/>
        </>}
        <ArtField name="透明 %" value={(art.opacity??1)*100} step={1} change={v=>change({...art,opacity:v/100})}/>
        {'zIndex' in art ? <ArtField name="层级" step={1} value={art.zIndex} change={zIndex=>change({...art,zIndex})}/> :
          <select aria-label="CG 适配" value={art.fit??'cover'} onChange={e=>change({...art,fit:e.target.value as 'cover'|'contain'})}>
            <option value="cover">铺满</option><option value="contain">完整</option></select>}
      </div>
      {bounds && <small>{Math.round(bounds.width)} × {Math.round(bounds.height)} px　{overflow?'越界 · '+overflow:'画面内'}</small>}
      <div className="dp-values">{actions}</div>
      <small>最近定义 · {origin?.nodeId} / {origin?.lineId}</small>
      {different && <label>写入<select aria-label="立绘写入位置" value={source===scope?'source':'current'}
        onChange={e=>setSource(e.target.value==='source'?scope:undefined)}>
        <option value="current">当前对白</option><option value="source">最近定义所在对白</option>
      </select></label>}
      <small>{modified?'松开鼠标自动写入草稿':message||'自动写入草稿 · 拖四角缩放，方向键微调，Alt 拖动已选层。'}</small>
    </>}
  </div>;
  return {editing,overlay,context,inspector,nudge,reset,update,finish};
}
