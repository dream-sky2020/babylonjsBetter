import {useRef,useEffect,useState} from 'react';
import {expression} from './editing';

type Props={label:string;value:number|string;min?:number;max?:number;step?:number;onChange(v:number):void;relative?(s:string):void};
export function NumberField({label,value,min=-Infinity,max=Infinity,step=1,onChange,relative}:Props){
  const [draft,setDraft]=useState<string>();
  const drag=useRef<{x:number;delta:number}|null>(null);
  const skip=useRef(false);
  const commit=(s:string)=>{
    const result=expression(s,Number(value));
    if(result===undefined)return;
    if(relative && /^[+*/-]=/.test(s))relative(s);
    else onChange(Math.max(min,Math.min(max,result)));
  };
  const nudge=(delta:number)=>commit('+='+delta);
  const input=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    const el=input.current;
    if(!el)return;
    const wheel=(e:WheelEvent)=>{
      if(document.activeElement!==el||!e.deltaY)return;
      e.preventDefault();setDraft(undefined);
      nudge(-Math.sign(e.deltaY)*step*(e.shiftKey?10:e.ctrlKey ? .1:1));
    };
    el.addEventListener('wheel',wheel,{passive:false});
    return ()=>el.removeEventListener('wheel',wheel);
  });
  return <label className="control-field ui-numeric">
    <span title="拖动调整，Shift 加速，Ctrl 微调。支持 1920/2、+=10、*=1.2"
      onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,delta:0};}}
      onPointerMove={e=>{const d=drag.current;if(!d)return;d.delta=Math.round((e.clientX-d.x)/3)*step*(e.shiftKey?10:e.ctrlKey ? .1 : 1);setDraft(String(+(Number(value)+d.delta).toFixed(5)));}}
      onPointerUp={()=>{const d=drag.current;if(d?.delta)nudge(d.delta);drag.current=null;setDraft(undefined);}}
      onPointerCancel={()=>{drag.current=null;setDraft(undefined);}}>{label}</span>
    <input ref={input} aria-label={label} type="text" inputMode="decimal" value={draft??value} placeholder="多个值"
      aria-invalid={draft!==undefined&&expression(draft,Number(value))===undefined}
      onChange={e=>setDraft(e.target.value)} onBlur={()=>{
        if(!skip.current && draft!==undefined)commit(draft.trim());
        skip.current=false;setDraft(undefined);
      }} onKeyDown={e=>{
        if(e.key==='Escape'){skip.current=true;e.currentTarget.blur();}
        if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}
        if(e.key==='ArrowUp'||e.key==='ArrowDown'){
          e.preventDefault();setDraft(undefined);nudge((e.key==='ArrowUp'?1:-1)*step*(e.shiftKey?10:e.ctrlKey ? .1 : 1));
        }
      }}/>
  </label>;
}
