import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { dimension, zoomAround, type Size } from './resolution';

export function usePreviewCamera(size:Size, follow:boolean, margin=1) {
  const ref=useRef<HTMLDivElement>(null);
  const [bounds,resize]=useState({width:960,height:540});
  const [camera,set]=useState<{x:number;y:number;scale:number}>();
  const space=useRef(false), moved=useRef(false);
  const drag=useRef<{x:number;y:number;pointer:number} | undefined>(undefined);
  useEffect(()=>{
    const el=ref.current!;
    const measure=()=>resize({width:el.clientWidth||960,height:el.clientHeight||540});
    const observer=new ResizeObserver(measure);
    measure(); observer.observe(el);
    const blur=()=>{ space.current=false; drag.current=undefined; };
    window.addEventListener('blur',blur);
    return ()=>{observer.disconnect();window.removeEventListener('blur',blur);};
  },[]);
  const width=follow?dimension(bounds.width):size.width;
  const height=follow?dimension(bounds.height):size.height;
  const fit={x:0,y:0,scale:follow?1:Math.max(.001,margin*Math.min((bounds.width-40)/width,(bounds.height-40)/height))};
  const view=camera??fit;
  const zoom=(factor:number,x=0,y=0)=>set(old=>zoomAround(old??fit,factor,x,y));
  useEffect(()=>{
    const el=ref.current!;
    const handle=(e:WheelEvent)=>{
      e.preventDefault();
      const rect=el.getBoundingClientRect();
      const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?300:1);
      zoom(Math.exp(-Math.max(-300,Math.min(300,delta))*.0015),e.clientX-rect.left-rect.width/2,e.clientY-rect.top-rect.height/2);
    };
    el.addEventListener('wheel',handle,{passive:false});
    return ()=>el.removeEventListener('wheel',handle);
  },[fit.scale]);
  const end=(e:PointerEvent)=>{
    if (drag.current?.pointer===e.pointerId) { drag.current=undefined; e.stopPropagation(); }
  };
  const handlers={
    onClickCapture(e:React.MouseEvent){if(moved.current){e.stopPropagation();e.preventDefault();}},
    onPointerDownCapture(e:PointerEvent<HTMLDivElement>) {
      if (e.button!==1 && !(space.current && e.button===0)) {moved.current=false;return;}
      e.preventDefault();e.stopPropagation();moved.current=true;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current={x:e.clientX-view.x,y:e.clientY-view.y,pointer:e.pointerId};
    },
    onPointerMoveCapture(e:PointerEvent) {
      const d=drag.current;
      if (!d || d.pointer!==e.pointerId) return;
      e.stopPropagation();set({x:e.clientX-d.x,y:e.clientY-d.y,scale:view.scale});
    },
    onPointerUpCapture:end,onPointerCancelCapture:end,
  };
  return {ref,view,width,height,zoom,setView:set,handlers,space,moved,fit:()=>set(undefined),actual:()=>set({x:0,y:0,scale:1})};
}
