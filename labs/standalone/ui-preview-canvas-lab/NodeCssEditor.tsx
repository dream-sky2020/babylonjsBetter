import { findVisual, NodeDomSource, type DomTarget } from './NodeDomSource';
import { legacyNodeCss } from './legacyNodeCss';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { inspectNodeCss, nodeCssLimit } from '@/core/ui-document/uiNodeCss';
import './nodeCssEditor.css';

export type CssCursor = {nodeId:string;start:number;end:number;scroll:number};

export function NodeCssEditor({value,locked,change,canvas,nodeId,expand,divider,cursor}:DomTarget & {
  value:string; locked:boolean; change:(text:string)=>void;
  expand?:()=>void; divider?:ReactNode; cursor:RefObject<CssCursor|null>;
}) {
  const input=useRef<HTMLTextAreaElement>(null);
  const [help,setHelp]=useState(false);
  const [position,setPosition]=useState('');
  const expanded=!expand;
  useLayoutEffect(()=>{
    const field=input.current, saved=cursor.current;
    cursor.current=null;
    if(!field || saved?.nodeId!==nodeId)return;
    field.focus({preventScroll:true});
    field.setSelectionRange(saved.start,saved.end);
    field.scrollTop=saved.scroll;
  },[cursor,nodeId]);
  const [notice,setNotice]=useState('');
  const [manual,setManual]=useState('');
  const [preview,setPreview]=useState({css:'',hint:'',partial:false});
  const refreshPreview=useCallback((visual:Element|null)=>{
    let next={css:'',hint:'当前节点尚未渲染',partial:false};
    if(visual){
      try { next={...legacyNodeCss(visual),hint:''}; }
      catch(error){ next.hint=(error as Error).message; }
    }
    setPreview(old=>old.css===next.css && old.hint===next.hint && old.partial===next.partial ? old : next);
  },[]);
  useEffect(()=>{
    if(!notice)return;
    const timer=setTimeout(()=>setNotice(''),3000);
    return ()=>clearTimeout(timer);
  },[notice]);
  async function copyCss(legacy=false){
    if(!legacy && value){
      try {await navigator.clipboard.writeText(value);setNotice('已复制自定义 CSS');setManual('')}
      catch {setManual(value)}
      return;
    }
    setManual('');
    const visual=canvas.current && findVisual(canvas.current,nodeId);
    if(!visual){setNotice('节点尚未渲染，无法复制');return;}
    try {
      const {css,partial}=legacyNodeCss(visual);
      try {
        await navigator.clipboard.writeText(css);
        setNotice(partial?'已复制可转换的 CSS，部分属性不支持':'已复制传统样式 CSS');
      } catch {
        setManual(css);
      }
    } catch(error){setNotice((error as Error).message)}
  }
  const {issues,count}=inspectNodeCss(value);
  const locate=(line:number)=>{
    const field=input.current;
    if(!field)return;
    const start=value.split('\n',line-1).reduce((sum,row)=>sum+row.length+1,0);
    const end=value.indexOf('\n',start);
    field.focus();
    field.setSelectionRange(start,end<0?value.length:end);
    field.scrollTop=Math.max(0,(line-2)*20);
  };
  return <div className="ui-node-css">
    <div className="ui-css-toolbar">
      <button type="button" className="ui-css-fill" disabled={locked || !!value || !preview.css}
        title={locked?'节点已锁定':value?'已有自定义 CSS，清空后可填入':preview.hint || '将灰色预览填入编辑框'}
        onClick={event=>{
          event.currentTarget.focus();
          change(preview.css);
          input.current?.focus({preventScroll:true});
          input.current?.setSelectionRange(0,0);
          if(input.current)input.current.scrollTop=0;
        }}>填入传统样式</button>
      <button type="button" title={value?'复制当前自定义 CSS':'复制传统样式为 CSS'} onClick={()=>void copyCss()}>复制 CSS</button>
      <button type="button" className="ui-css-copy-legacy" onClick={()=>void copyCss(true)}>复制传统样式为 CSS</button>
      <button type="button" className="ui-css-clear" disabled={!value || locked} onClick={event=>{
        event.currentTarget.focus();
        change('');
      }}>清空自定义 CSS</button>
      <button type="button" aria-label="CSS 语法帮助" aria-expanded={help} onClick={()=>setHelp(!help)}>?</button>
      {expand && <button type="button" title="放大编辑" aria-label="放大编辑" onClick={()=>{
        const field=input.current;
        if(field)cursor.current={nodeId,start:field.selectionStart,end:field.selectionEnd,scroll:field.scrollTop};
        expand();
      }}>⤢</button>}
    </div>
    {help && <div className="ui-css-help">直接填写属性，或用 &amp; 表示根元素。灰色文字是传统样式预览，填入后可编辑。
      <code>&amp;:hover {'{ color: gold; }'}</code>
      <code>&amp; [data-ui-part="text"] {'{ font-size: 20px; }'}</code>
    </div>}
    {manual && <div className="ui-css-manual">
      剪贴板不可用，请手动复制 <button type="button" onClick={()=>setManual('')}>关闭</button>
      <textarea aria-label="手动复制 CSS" readOnly value={manual} autoFocus onFocus={e=>e.currentTarget.select()}/>
    </div>}
    <textarea ref={input} aria-label="节点 CSS 样式" readOnly={locked} spellCheck={false}
      onSelect={event=>{
        const field=event.currentTarget;
        const lines=field.value.slice(0,field.selectionStart).split('\n');
        setPosition('行 '+lines.length+' · 列 '+(lines[lines.length-1].length+1));
      }}
      onBlur={()=>setPosition('')}
      autoCapitalize="off" autoCorrect="off" maxLength={nodeCssLimit} value={value}
      onKeyDown={event=>{
        if(locked || event.key!=='Enter' || event.nativeEvent.isComposing || event.shiftKey || event.ctrlKey || event.metaKey)return;
        const field=event.currentTarget;
        const {selectionStart:start,selectionEnd:end}=field;
        const line=value.slice(0,start).split('\n').pop() ?? '';
        const indent=line.match(/^[ \t]*/)?.[0] ?? '';
        const block=line.trimEnd().endsWith('{');
        if(!block && !indent)return;
        const next='\n'+indent+(block?'  ':'');
        const insert=next+(block && value[end]==='}'?'\n'+indent:'');
        if(value.length+insert.length-(end-start)>nodeCssLimit)return;
        event.preventDefault();
        field.setRangeText(insert,start,end,'end');
        field.setSelectionRange(start+next.length,start+next.length);
        change(field.value);
      }}
      placeholder={value?'':preview.css || preview.hint}
      onChange={event=>change(event.currentTarget.value)} />
    <div className="ui-css-status" role="status">
      <span>{notice || (locked?'节点已锁定':value?count+' 条有效声明':preview.css?(preview.partial?'传统样式预览 · 部分可转换':'传统样式预览'):'沿用组件外观')}</span>
      {issues.length>0 && <button type="button" onClick={()=>locate(issues[0].line)}>{issues.length} 处提示</button>}
      {position && <small>{position}</small>}
    </div>
    {issues.length>0 && <div className="ui-css-issues" role="status">
      {issues.slice(0,5).map(({line,message},i)=>
        <button type="button" key={i} onClick={()=>locate(line)}>第 {line} 行 · {message}</button>)}
      {issues.length>5 && <span>还有 {issues.length-5} 处提示</span>}
    </div>}
    {divider}
    <NodeDomSource canvas={canvas} nodeId={nodeId} expanded={expanded} onVisual={value?undefined:refreshPreview}/>
  </div>;
}
