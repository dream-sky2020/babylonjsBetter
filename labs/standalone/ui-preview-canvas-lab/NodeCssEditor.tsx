import { NodeDomSource, type DomTarget } from './NodeDomSource';
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { inspectNodeCss, nodeCssLimit } from '@/core/ui-document/uiNodeCss';
import './nodeCssEditor.css';

export function NodeCssEditor({value,locked,change,canvas,nodeId}:DomTarget & {
  value:string; locked:boolean; change:(text:string)=>void;
}) {
  const [expanded,setExpanded]=useState(false);
  const input=useRef<HTMLTextAreaElement>(null);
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
  const editor=<div className={'ui-node-css'+(expanded?' ui-node-css-large':'')}
    onKeyDown={event=>{if(expanded && event.key==='Escape'){event.stopPropagation();setExpanded(false);}}}>
    <NodeDomSource canvas={canvas} nodeId={nodeId}/>
    <div className="ui-css-tools">
      <span>{locked?'节点已锁定':count?count+' 条有效声明':'沿用组件外观'}</span>
      <button type="button" disabled={!value || locked} onClick={()=>change('')}>清空</button>
      <button type="button" onClick={()=>setExpanded(!expanded)}>{expanded?'收起':'放大编辑'}</button>
    </div>
    <textarea ref={input} aria-label="节点 CSS 样式" readOnly={locked} spellCheck={false}
      autoCapitalize="off" autoCorrect="off" maxLength={nodeCssLimit} value={value}
      placeholder={'background: #18232c;\nborder: 1px solid #536776;\nborder-radius: 8px;\n&:hover { color: gold; }'}
      onChange={event=>change(event.currentTarget.value)} />
    {issues.length>0 && <div className="ui-css-issues" role="status">
      {issues.slice(0,5).map(({line,message},i)=>
        <button type="button" key={i} onClick={()=>locate(line)}>第 {line} 行 · {message}</button>)}
      {issues.length>5 && <span>还有 {issues.length-5} 处提示</span>}
    </div>}
    <small>&amp; 表示组件根元素。示例 <code>&amp; .title {'{ color: gold; }'}</code>。{issues.length>0?'原文保留，未通过检查的声明不生效。':''}</small>
  </div>;
  return expanded?createPortal(editor,document.body):editor;
}
