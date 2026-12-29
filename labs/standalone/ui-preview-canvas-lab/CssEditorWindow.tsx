import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const storageKey = 'ui-preview-canvas-lab:css-window:v1';
const edges = ['n','ne','e','se','s','sw','w','nw'];
const clamp = (v:number, min:number, max:number) => Math.max(min, Math.min(v,max));
type Rect = {x:number;y:number;w:number;h:number};
type Layout = Rect & {ratio:number;dom:boolean};

function fit(rect:Rect):Rect {
  const w=clamp(rect.w, Math.min(480,innerWidth), innerWidth);
  const h=clamp(rect.h, Math.min(320,innerHeight), innerHeight);
  return {w,h,x:clamp(rect.x,0,innerWidth-w),y:clamp(rect.y,0,innerHeight-h)};
}

function initial():Layout {
  try {
    const saved=JSON.parse(localStorage.getItem(storageKey) || 'null');
    if(saved && [saved.x,saved.y,saved.w,saved.h,saved.ratio].every(Number.isFinite))
      return {...fit(saved),ratio:clamp(saved.ratio,.2,.6),dom:saved.dom!==false};
  } catch { /* Storage may be disabled. */ }
  const w=Math.min(870,innerWidth*.67);
  return {...fit({x:innerWidth-w-28,y:innerHeight*.1,w,h:innerHeight*.76}),ratio:.36,dom:true};
}

type Gesture = {id:number;kind:string;x:number;y:number;rect:Rect;ratio:number};
export function CssEditorWindow({title,pinned,togglePin,close,children}:{
  title:string;pinned:boolean;togglePin?:()=>void;close:()=>void;
  children:(divider:ReactNode)=>ReactNode;
}) {
  const [layout,setLayout]=useState(initial);
  const [maximized,setMaximized]=useState(false);
  const drag=useRef<Gesture|null>(null);
  useEffect(()=>{
    const resize=()=>setLayout(prev=>({...prev,...fit(prev)}));
    window.addEventListener('resize',resize);
    return ()=>window.removeEventListener('resize',resize);
  },[]);
  useEffect(()=>{
    // Keep synchronous storage writes out of pointer movement.
    const save=()=>{
      try {localStorage.setItem(storageKey,JSON.stringify(layout))} catch { /* Session only. */ }
    };
    const timer=setTimeout(save,180);
    return ()=>clearTimeout(timer);
  },[layout]);
  const latest=useRef(layout);
  useEffect(()=>{latest.current=layout},[layout]);
  useEffect(()=>()=>{
    try {localStorage.setItem(storageKey,JSON.stringify(latest.current))} catch { /* Session only. */ }
  },[]);
  const rect=maximized?{x:0,y:0,w:innerWidth,h:innerHeight}:layout;
  const start=(kind:string)=>(e:PointerEvent<HTMLDivElement>)=>{
    if(e.button!==0 || drag.current || (maximized && kind!=='split'))return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current={id:e.pointerId,kind,x:e.clientX,y:e.clientY,rect,ratio:layout.ratio};
  };
  function move(e:PointerEvent<HTMLDivElement>){
    const d=drag.current;
    if(!d || d.id!==e.pointerId)return;
    const dx=e.clientX-d.x, dy=e.clientY-d.y;
    const {x,y,w,h}=d.rect;
    if(d.kind==='split'){
      const ratio=clamp(d.ratio+dx/w,.2,.6);
      setLayout(prev=>({...prev,ratio}));
      return;
    }
    if(d.kind==='move'){
      setLayout(prev=>({...prev,...fit({x:x+dx,y:y+dy,w,h})}));
      return;
    }
    const left=d.kind.includes('w')?clamp(x+dx,0,x+w-Math.min(480,innerWidth)):x;
    const top=d.kind.includes('n')?clamp(y+dy,0,y+h-Math.min(320,innerHeight)):y;
    const right=d.kind.includes('e')?clamp(x+w+dx,x+480,innerWidth):x+w;
    const bottom=d.kind.includes('s')?clamp(y+h+dy,y+320,innerHeight):y+h;
    setLayout(prev=>({...prev,...fit({x:left,y:top,w:right-left,h:bottom-top})}));
  }
  const toggleMax=()=>setMaximized(v=>!v);
  const divider=layout.dom && <div className="ui-css-divider" role="separator" aria-label="调整 DOM 区域宽度"
    aria-orientation="vertical" tabIndex={0} aria-valuemin={20} aria-valuemax={60} aria-valuenow={Math.round(layout.ratio*100)}
    onPointerDown={start('split')} onKeyDown={e=>{
      if(e.key!=='ArrowLeft' && e.key!=='ArrowRight')return;
      e.preventDefault();e.stopPropagation();
      const delta=e.key==='ArrowLeft'?-.025:.025;
      setLayout(prev=>({...prev,ratio:clamp(prev.ratio+delta,.2,.6)}));
    }}/>;
  return createPortal(<div role="dialog" aria-label="CSS 编辑器" className="ui-node-css-large"
    data-dom={layout.dom} data-maximized={maximized}
    style={{left:rect.x,top:rect.y,width:rect.w,height:rect.h,'--dom-width':layout.ratio*100+'%'} as React.CSSProperties}
    onPointerMove={move} onLostPointerCapture={e=>{if(drag.current?.id===e.pointerId)drag.current=null}}
    onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();close()}}}>
    <header className="ui-css-window-bar">
      <div className="ui-css-grip" title={title+' · 拖动移动，双击最大化或还原'} onPointerDown={start('move')} onDoubleClick={toggleMax}>
        <strong>⠿ CSS</strong><span>{title}</span>
      </div>
      <button type="button" aria-pressed={layout.dom} title="显示或隐藏 DOM 结构" onClick={()=>setLayout(prev=>({...prev,dom:!prev.dom}))}>DOM</button>
      <button type="button" disabled={!togglePin} aria-pressed={pinned} title="固定当前节点，切换选择时保持编辑目标" onClick={togglePin}>{pinned?'取消固定':'固定'}</button>
      <button type="button" aria-label={maximized?'还原':'最大化'} onClick={toggleMax}>{maximized?'❐':'□'}</button>
      <button type="button" aria-label="收起 CSS 编辑器" title="收起 (Esc)" onClick={close}>×</button>
    </header>
    {children(divider)}
    {!maximized && edges.map(edge=><div key={edge} className="ui-css-edge" data-edge={edge} style={{cursor:edge+'-resize'}} onPointerDown={start(edge)}/>)}
  </div>,document.body);
}
