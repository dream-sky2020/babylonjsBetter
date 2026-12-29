import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { UiReactComponentProps } from './uiDocument.types';
import { buttonDefaults } from '../ui/prefabs/interaction';

function read({node,runtime}:UiReactComponentProps,key:string,fallback:unknown) {
  const binding=node.bindings?.[key];
  return binding ? runtime.resolveBinding(binding.source,binding.fallback ?? fallback) : fallback;
}

export function UiButton(props:UiReactComponentProps & {style:CSSProperties; content:string}) {
  const {node,runtime,style,content,onAction}=props;
  const p:Record<string,unknown>={...buttonDefaults,...node.props};
  const [hover,setHover]=useState(false);
  const [focus,setFocus]=useState(false);
  const [pressed,setPressed]=useState(false);
  const interactive=runtime.mode!=='edit';
  const state=!p.interactable?'disabled':interactive && pressed?'pressed':interactive && hover?'hover':
    p.selected || (interactive && focus)?'selected':'normal';
  const image=p[state+'Image'] || p.normalImage;
  return <button data-ui-part="root" data-ui-control={node.id} data-ui-state={state} type="button" aria-label={content || node.name}
    disabled={!p.interactable} tabIndex={interactive?0:-1}
    onPointerEnter={()=>setHover(true)} onPointerLeave={()=>{setHover(false);setPressed(false);}}
    onFocus={()=>setFocus(true)} onBlur={()=>{setFocus(false);setPressed(false);}}
    onPointerDown={()=>setPressed(true)} onPointerUp={()=>setPressed(false)} onPointerCancel={()=>setPressed(false)}
    onKeyDown={e=>{if(e.key===' '||e.key==='Enter')setPressed(true);}} onKeyUp={()=>setPressed(false)}
    style={{...style, cursor:p.interactable?'pointer':'default',
      backgroundColor:p.transition==='color' && state!=='normal'?String(p[state+'Color']):style.backgroundColor,
      backgroundImage:p.transition==='image' && image?'url('+JSON.stringify(image)+')':'none',backgroundSize:'100% 100%',
      transition:p.transition==='color'?'background-color '+Number(p.duration)+'ms':'none'}}
    onClick={event=>{event.stopPropagation();onAction?.(String(read(props,'action',p.action)));}}>{content}</button>;
}

export function UiControl(props:UiReactComponentProps) {
  const {node,runtime,onAction}=props;
  const {type,props:p}=node;
  const edit=runtime.mode==='edit';
  const disabled=!p.interactable;
  const initial=String(read(props,'value',p.value??''));
  const [value,setValue]=useState(initial);
  const range=useRef<HTMLInputElement>(null);
  useEffect(()=>setValue(initial),[initial,edit]);
  const current=edit?initial:value;
  const minimum=Number(p.minimum), maximum=Math.max(minimum,Number(p.maximum));
  const step=Math.max(.0001,Number(p.step));
  const vertical=!!p.vertical;
  const target=String(p.scrollTarget??'');
  const scrollElement=useRef<HTMLElement|null>(null);
  useEffect(()=>{
    if(edit||type!=='scrollbar'||!target)return;
    const root=range.current?.closest('[data-ui-document]');
    const el=root?.querySelector<HTMLElement>('[data-ui-node="'+CSS.escape(target)+'"] > [data-ui-viewport]');
    if(!el)return;
    scrollElement.current=el;
    const sync=()=>{
      const span=vertical?el.scrollHeight-el.clientHeight:el.scrollWidth-el.clientWidth;
      const ratio=span>0?(vertical?el.scrollTop:el.scrollLeft)/span:0;
      setValue(String(minimum+(maximum-minimum)*ratio));
    };
    sync(); el.addEventListener('scroll',sync);
    return ()=>{scrollElement.current=null;el.removeEventListener('scroll',sync);};
  },[target,type,edit,vertical,minimum,maximum]);
  const change=(next:string)=>{
    if(edit||disabled)return;
    setValue(next);
    const el=scrollElement.current;
    if(el && maximum>minimum) {
      const ratio=(Number(next)-minimum)/(maximum-minimum);
      if(vertical)el.scrollTop=ratio*(el.scrollHeight-el.clientHeight);
      else el.scrollLeft=ratio*(el.scrollWidth-el.clientWidth);
    }
    const action=String(read(props,'action',p.action));
    if(action)onAction?.(p.password ? action : action.replaceAll('{value}',()=>next),next);
  };
  const attrs={'data-ui-control':node.id,disabled,tabIndex:edit?-1:0,'aria-label':node.name};
  const style:CSSProperties={width:'100%',height:'100%',boxSizing:'border-box',margin:0,border:0,
    background:String(p.fill),color:String(p.textColor),fontSize:Number(p.fontSize),accentColor:String(p.accent),
    opacity:disabled ? .5 : 1,padding:'0 8px',pointerEvents:edit?'none':undefined};
  if(type==='click-area')return <button data-ui-part="root" {...attrs} type="button" style={{width:'100%',height:'100%',border:edit?'1px dashed #79cbff':'none',
    background:edit?'#79cbff15':'transparent',color:'#79cbff',cursor:disabled?'default':'pointer'}}
    onClick={e=>{e.stopPropagation();change('');}}>{edit?node.name:null}</button>;
  if(type==='toggle'||type==='radio')return <label data-ui-part="root" style={{...style,display:'flex',alignItems:'center',gap:8}}>
    <input data-ui-part="control" {...attrs} style={{width:'1em',height:'1em',fontSize:'inherit',accentColor:'inherit'}}
      type={type==='toggle'?'checkbox':'radio'} name={type==='radio'?runtime.scope+'-'+String(p.radioGroup):undefined}
      defaultChecked={!!p.checked} key={String(p.checked)+runtime.mode}
      onChange={e=>change(type==='radio'?String(p.content):String(e.target.checked))}/>{String(p.content)}</label>;
  if(type==='dropdown')return <select data-ui-part="root" {...attrs} style={style} value={current} onChange={e=>change(e.target.value)}>
    {String(p.options).split(/\r?\n/).filter(Boolean).map((option,i)=><option data-ui-part="option" data-ui-key={i} key={i} value={option}>{option}</option>)}
  </select>;
  if(type==='slider'||type==='scrollbar')return <div data-ui-part="root" style={{...style,display:'flex',alignItems:'center',gap:6,flexDirection:vertical?'column':'row',padding:2}}>
    <input data-ui-part="range" {...attrs} ref={range} type="range" min={minimum} max={maximum} step={step} value={current}
      style={{minWidth:0,minHeight:0,flex:1,margin:0,width:'100%',height:'100%',padding:0,accentColor:'inherit',writingMode:vertical?'vertical-lr':'horizontal-tb'}}
      onChange={e=>change(e.target.value)}/>{!!p.showValue && <output data-ui-part="value">{current}</output>}
  </div>;
  if(type==='number-input')return <input data-ui-part="root" {...attrs} style={style} type="number" min={minimum} max={maximum} step={step}
    value={current} onChange={e=>{const v=e.target.value;if(v===''||+v<minimum||+v>maximum)setValue(v);else change(v);}}
    onBlur={()=>{const v=String(Math.max(minimum,Math.min(maximum,Number(current))));if(v!==current)change(v);}}/>;
  return <input data-ui-part="root" {...attrs} style={style} type={p.password?'password':'text'} value={current} maxLength={Number(p.maxLength)||undefined}
    placeholder={String(p.placeholder)} onChange={e=>change(e.target.value)}/>;
}
