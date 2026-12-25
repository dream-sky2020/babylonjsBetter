import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { DialogueEditorDocument } from '@/core/dialogue-map/dialogueMap.types';
import { isDialogueVisuals } from '@/core/dialogue-map/dialogueVisuals';
import { loadDialoguePortraitImage } from '@/core/dialogue-preview/dialoguePortraitDrawing';
import { artworkPatch, lineAt, mergeArt, type Art, type Scene, type previewArtwork, type WriteArt } from './previewArtwork';

export type ArtController = ReturnType<typeof previewArtwork>;
type Box = {left:number;top:number;width:number;height:number};
const round=(v:number)=>Math.round(v*10000)/10000;
function box(art:Art,w:number,h:number,ratio:number):Box {
  if (!('zIndex' in art)) {
    const scale=art.scale??1;
    return {left:((art.position?.x??.5)-scale/2)*w,top:((art.position?.y??.5)-scale/2)*h,width:w*scale,height:h*scale};
  }
  const height=art.scale*Math.min(h*.78,w*.43875);
  const width=height*(art.crop ? art.crop.width/art.crop.height : ratio);
  return {left:art.position.x*w-width/2,top:art.position.y*h-height,width,height};
}
function ArtField({name,value,change,step=.01}:{name:string;value:number;change:(v:number)=>void;step?:number}) {
  const [text,type]=useState<string>();
  return <label>{name}<input type="number" step={step} value={text??round(value)}
    onChange={e=>{type(e.target.value);if(Number.isFinite(e.target.valueAsNumber)) change(e.target.valueAsNumber);}}
    onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}} onBlur={()=>type(undefined)} /></label>;
}
export function useArtwork(scene:Scene|undefined, controller:React.RefObject<ArtController|undefined>,
  doc:DialogueEditorDocument, write:WriteArt,width:number,height:number,zoom:number,editing:boolean) {
  const [selection,select]=useState<string>();
  const [draft,setDraft]=useState<{scene:Scene;id:string;art:Art}>();
  const [source,setSource]=useState<string>();
  const [message,notify]=useState('');
  const [ratios,setRatios]=useState<Record<string,number>>({});
  const drag=useRef<{x:number;y:number;art:Art;id:string;resize:boolean;distance:number;cx:number;cy:number;pointer:number;scene?:Scene;latest?:Art}|undefined>(undefined);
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
      if(active && image) setRatios(old=>({...old,[src]:image.naturalWidth/image.naturalHeight}));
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
  const rect=(a:Art)=>box(a,width,height,ratios[a.src]??.7);
  const position=(a:Art)=>a.position??{x:.5,y:.5};
  const move=(a:Art,x:number,y:number,key=id)=>change({...a,position:{x:round(position(a).x+x/width),y:round(position(a).y+y/height)}},key);
  function start(e:PointerEvent<HTMLDivElement>,key:string,item:Art) {
    if(e.button!==0 || drag.current)return;
    e.preventDefault();e.stopPropagation();showMenu(undefined);
    if (e.altKey && art) {key=id;item=art;}
    choose(key);
    e.currentTarget.focus({preventScroll:true}); e.currentTarget.setPointerCapture(e.pointerId);
    const r=e.currentTarget.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+('zIndex' in item?r.height:r.height/2);
    drag.current={pointer:e.pointerId,scene,x:e.clientX,y:e.clientY,art:item,id:key,resize:(e.target as HTMLElement).tagName==='I',cx,cy,distance:Math.max(1,Math.hypot(e.clientX-cx,e.clientY-cy))};
  }
  function update(e:PointerEvent) {
    const d=drag.current;
    if(!d || e.pointerId!==d.pointer)return;
    if(d.resize) change({...d.art,scale:Math.max(.01,round((d.art.scale??1)*Math.hypot(e.clientX-d.cx,e.clientY-d.cy)/d.distance))},d.id);
    else {
      let x=e.clientX-d.x,y=e.clientY-d.y;
      if(e.shiftKey){if(Math.abs(x)>Math.abs(y)) y=0;else x=0;}
      move(d.art,x/zoom,y/zoom,d.id);
    }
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
  const bounds=art && rect(art);
  const overflow=bounds && [['左',-bounds.left],['上',-bounds.top],['右',bounds.left+bounds.width-width],['下',bounds.top+bounds.height-height]]
    .filter(([,n])=>Number(n)>.5).map(([side,n])=>side+' '+Math.round(Number(n))+' px').join(' · ');
  const replace=()=>{
    const src=window.prompt('项目图片资源路径',art?.src);
    if(art && src?.trim()) change('zIndex' in art?{...art,src:src.trim(),crop:null}:{...art,src:src.trim()});
  };
  const overlay=editing && <div className="dp-art" onPointerDown={()=>showMenu(undefined)}>
    {[...layers].map(([key,item])=><div className="dp-box" key={key} tabIndex={0} aria-label={key||'CG'}
      data-selected={key===id} style={rect(item)}
      onPointerDown={e=>start(e,key,item)}
      onLostPointerCapture={e=>finish(e,true)}
      onContextMenu={e=>{e.preventDefault();choose(key);showMenu({x:e.clientX,y:e.clientY});}}>
      <span>{key||'CG'}</span><b style={{top:key?'100%':'50%'}}/>
      {id===key && ['0','100%'].map(left=><i key={left} style={{left}}/>)}
    </div>)}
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
      <div className="dp-values" key={id}>
        <ArtField name="X" value={position(art).x} change={x=>change({...art,position:{...position(art),x}})}/>
        <ArtField name="Y" value={position(art).y} change={y=>change({...art,position:{...position(art),y}})}/>
        <ArtField name="缩放" value={art.scale??1} change={scale=>change({...art,scale})}/>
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
      <small>{modified?'松开鼠标自动写入草稿':message||'自动写入草稿 · 拖上角缩放，方向键微调，Alt 拖动已选层。'}</small>
    </>}
  </div>;
  return {editing,overlay,context,inspector,nudge,reset,update,finish};
}
