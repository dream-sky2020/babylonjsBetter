import {observeVisualView} from '@/core/dialogue-visuals/viewport';
import type {View} from '@/core/dialogue-visuals/layout';
import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {LabViewportManager} from '@/labs/kit/labViewportManager';
import {createDialogueVisualLayer} from '@/labs/modules/shared/dialogue/dialogueVisualLayer';
import {createLabUiRuntime} from '@/labs/modules/shared/ui-runtime/uiRuntime.labModule';
import type {DialoguePreviewPresetLibrary} from '@/core/dialogue-preview/dialoguePreview.types';
import type {PreviewScreens} from './previewScreens';

export type Projection={screens:PreviewScreens;library?:DialoguePreviewPresetLibrary;layout:string};
type Props=Projection & {size:string; background:CSSProperties; expand():void; editing:boolean; active:boolean; activate():void; onView:(view:View)=>void; overlay:(view:View)=>React.ReactNode};
export function PreviewComparison({size,background,expand,screens,library,layout,editing,active,activate,onView,overlay}:Props) {
  const [width,height]=size.split('x').map(Number);
  const root=useRef<HTMLDivElement>(null), canvas=useRef<HTMLCanvasElement>(null),cell=useRef<HTMLDivElement>(null);
  const [scale,setScale]=useState(.1);
  const [view,measureView]=useState<View>({width,height});
  useEffect(()=>{
    if(editing)return observeVisualView(root.current!,next=>{measureView(next);onView(next);});
  },[editing,width,height]);
  const [error,warn]=useState('');
  useEffect(()=>{
    const el=cell.current!;
    const measure=()=>setScale(Math.max(.001,Math.min(el.clientWidth/width,el.clientHeight/height)));
    const observer=new ResizeObserver(measure);
    observer.observe(el);measure();
    return ()=>observer.disconnect();
  },[width,height]);
  useEffect(()=>{
    if(!library)return;
    const el=root.current!;
    const viewport=new LabViewportManager(el,canvas.current!,{setInputEnabled(){}},()=>{});
    const runtime=createLabUiRuntime({viewport,previewRoot:el,ui:{setStatus:warn}},async()=>library);
    const disconnect=screens.attach({ui:runtime.service,art:createDialogueVisualLayer(viewport),error:warn});
    return ()=>{queueMicrotask(()=>{disconnect();runtime.dispose();viewport.dispose();});};
  },[library,screens]);
  return <section className="dp-cell" data-active={editing&&active} onPointerDownCapture={activate} data-resolution={size}>
    <header><strong>{width} × {height}</strong><span>{Math.round(scale*100)}%</span>
      <button type="button" onClick={expand} title="回到单屏并使用此分辨率">单屏 ↗</button></header>
    <div ref={cell} className="dp-fit">
      <div className="dp-screen" data-editing={editing} data-outside="clip" style={{width,height,'--dp-unit':1/scale+'px',transform:'translate(-50%,-50%) scale('+scale+')'} as CSSProperties}>
        <div className="dp-background" style={background}/>
        <div ref={root} className="dialogue-flow-viewport" data-logical-viewport={layout}><canvas ref={canvas} hidden/></div>
        {overlay(view)}
      </div>
      {error && <small>{error}</small>}
    </div>
  </section>;
}
