import { useEffect, useRef, type RefObject } from 'react';
import type { UiDocument } from './uiDocument.types';

const directions = ['Up','Down','Left','Right'] as const;
type Direction = typeof directions[number];

function move(root:HTMLElement,doc:UiDocument,direction:Direction) {
  const items=Array.from(root.querySelectorAll<HTMLElement>('[data-ui-control]:enabled'));
  const current=items.find(item=>item===document.activeElement);
  const props=(el:HTMLElement)=>doc.nodes[el.dataset.uiControl!]?.props ?? {};
  if(!current) {
    (items.find(el=>props(el).initialFocus)??items[0])?.focus();
    return;
  }
  const p=props(current);
  if(p.navigation==='none')return;
  if(p.navigation==='manual') {
    items.find(el=>el.dataset.uiControl===p['nav'+direction])?.focus();
    return;
  }
  const r=current.getBoundingClientRect();
  let best:HTMLElement|undefined;
  let score=Infinity;
  for(const el of items) {
    if(el===current || props(el).navigation==='none')continue;
    const b=el.getBoundingClientRect();
    const dx=b.left+b.right-r.left-r.right,dy=b.top+b.bottom-r.top-r.bottom;
    const along={Left:-dx,Right:dx,Up:-dy,Down:dy}[direction];
    if(along<=0)continue;
    // Prefer the same row/column, even when a disabled neighbour has to be skipped.
    const overlaps = direction==='Left'||direction==='Right'
      ? b.top<r.bottom && b.bottom>r.top : b.left<r.right && b.right>r.left;
    const cost=(dx*dx+dy*dy)/along + (overlaps ? 0 : 1e6);
    if(cost<score){score=cost;best=el;}
  }
  best?.focus();
}

export function useUiNavigation(ref:RefObject<HTMLDivElement|null>,doc:UiDocument,mode:string) {
  const last = useRef('');
  useEffect(()=>{
    const root=ref.current;
    if(!root||mode==='edit'||!root.querySelector('[data-ui-control]'))return;
    const onKey=(event:KeyboardEvent)=>{
      if(event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey)return;
      const direction=directions.find(dir=>event.key==='Arrow'+dir);
      const t=event.target;
      if(!(t instanceof HTMLElement) || !t.hasAttribute('data-ui-control'))return;
      if(event.key==='Enter' && t instanceof HTMLInputElement && ['checkbox','radio'].includes(t.type)){
        event.preventDefault();t.click();return;
      }
      if(!direction||t instanceof HTMLSelectElement)return;
      if(t instanceof HTMLInputElement && !['checkbox','radio'].includes(t.type)) {
        if(t.type!=='range')return;
        const vertical=!!doc.nodes[t.dataset.uiControl!]?.props.vertical;
        if(vertical===(direction==='Up'||direction==='Down'))return;
      }
      event.preventDefault();
      move(root,doc,direction);
    };
    root.addEventListener('keydown',onKey);
    let frame=0;
    const poll=()=>{
      frame=requestAnimationFrame(poll);
      if(!root.contains(document.activeElement) || !document.activeElement?.hasAttribute('data-ui-control') ||
        !document.hasFocus() || document.querySelector('dialog[open]'))return;
      const pad=Array.from(navigator.getGamepads()).find(Boolean);
      if(!pad){last.current='';return;}
      const dir=directions.find((_,i)=>pad.buttons[12+i]?.pressed);
      const key=pad.buttons[0]?.pressed?'confirm':dir ??
        (pad.axes[0]<-.6?'Left':pad.axes[0]>.6?'Right':pad.axes[1]<-.6?'Up':pad.axes[1]>.6?'Down':'');
      if(key && key!==last.current){
        const target=document.activeElement;
        if(key==='confirm' && target instanceof HTMLElement)target.click();
        else if(key!=='confirm'){
          if(target instanceof HTMLSelectElement && (key==='Up'||key==='Down')) {
            target.selectedIndex=Math.max(0,Math.min(target.options.length-1,target.selectedIndex+(key==='Up'?-1:1)));
            target.dispatchEvent(new Event('change',{bubbles:true}));
          }else if(target instanceof HTMLInputElement && target.type==='range' &&
            !!doc.nodes[target.dataset.uiControl!]?.props.vertical===(key==='Up'||key==='Down')){
            if(key==='Right'||key==='Down')target.stepUp();else target.stepDown();
            target.dispatchEvent(new Event('input',{bubbles:true}));
          }else move(root,doc,key);
        }
      }
      last.current=key;
    };
    if(typeof navigator.getGamepads==='function')frame=requestAnimationFrame(poll);
    return ()=>{root.removeEventListener('keydown',onKey);cancelAnimationFrame(frame);};
  },[ref,doc,mode]);
  useEffect(()=>{
    const root=ref.current;
    if(!root||mode==='edit')return;
    const items=Array.from(root.querySelectorAll<HTMLElement>('[data-ui-control]:enabled'));
    const initial=items.find(el=>doc.nodes[el.dataset.uiControl!]?.props.initialFocus);
    (initial ?? (mode==='preview'?items.find(el=>el.tagName==='BUTTON') ?? items[0]:undefined))?.focus({preventScroll:true});
  },[ref,mode,doc.presetKey]);
}
