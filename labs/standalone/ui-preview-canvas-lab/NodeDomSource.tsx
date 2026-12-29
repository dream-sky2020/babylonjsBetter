import {useEffect, useRef, useState, type RefObject} from 'react';

const voidTag = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const escapeHtml = (s:string) => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

// A selector reference, never a second live copy of the component or its resources.
function describe(visual:Element) {
  const rows:string[]=[];
  let remaining=480;
  const visit=(node:Node,indent:string)=>{
    if (--remaining<0) return;
    if (node.nodeType===Node.TEXT_NODE) {
      const text=node.textContent?.trim();
      if (text) rows.push(indent+escapeHtml(text));
      return;
    }
    if (!(node instanceof Element) || node.matches('style,script,[data-ui-node]')) return;
    const tag=node.localName;
    let opening=indent+'<'+tag;
    for(const {name,value} of node.attributes){
      if (!/^(?:class|id|role|type|disabled|checked|data-.+|aria-.+)$/.test(name)) continue;
      opening+=' '+name+'="'+escapeHtml(value).replaceAll('"','&quot;')+'"';
    }
    opening+='>';
    if (voidTag.has(tag)) { rows.push(opening); return; }
    const closing='</'+tag+'>';
    if (!node.childNodes.length || (node.childNodes.length===1 && node.firstChild?.nodeType===Node.TEXT_NODE)) {
      rows.push(opening+escapeHtml(node.textContent??'')+closing);
      return;
    }
    rows.push(opening);
    for (const child of node.childNodes) {
      visit(child,indent+'  ');
      if (remaining<0) break;
    }
    rows.push(indent+closing);
  };
  for(const child of visual.childNodes) {
    visit(child,'');
    if(remaining<0)break;
  }
  if(remaining<0)rows.push('<!-- 结构过长，已省略后续内容 -->');
  return rows.join('\n');
}

export type DomTarget = {canvas:RefObject<HTMLDivElement|null>; nodeId:string};

export function findVisual(shell:Element, nodeId:string) {
  return shell.querySelector('.ui-react-editor[data-ui-editor-mode="edit"] [data-ui-visual="'+CSS.escape(nodeId)+'"]');
}

export function NodeDomSource({canvas,nodeId,onVisual,expanded}:DomTarget & {expanded:boolean;onVisual?:(visual:Element|null)=>void}) {
  const [html,setHtml]=useState('');
  const [copied,setCopied]=useState(false);
  const [shown,setOpen]=useState(false);
  const open=expanded || shown;
  const field=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{
    const shell=canvas.current;
    if(!shell)return;
    let frame=0;
    let visual:Element|null=null;
    const observer=new MutationObserver(records=>{
      if(!onVisual && records.every(m=>m.type==='attributes' && m.attributeName==='style'))return;
      if(!frame)frame=requestAnimationFrame(refresh);
    });
    function refresh(){
      frame=0;
      if(!shell)return;
      if(!visual || !shell.contains(visual) || visual.getAttribute('data-ui-visual')!==nodeId){
        observer.disconnect();
        visual=findVisual(shell,nodeId);
        if(visual){
          observer.observe(visual,{attributes:true,childList:true,characterData:true,subtree:true});
          // Detect hiding, reparenting or replacing the selected node without
          // observing every other component's text and attribute updates.
          for(let p=visual.parentElement;p && p!==shell;p=p.parentElement)observer.observe(p,{childList:true});
        }
        observer.observe(shell,{childList:true,subtree:!visual});
      }
      setHtml(visual?describe(visual):'');
      onVisual?.(visual);
    }
    refresh();
    return ()=>{observer.disconnect();cancelAnimationFrame(frame)};
  },[canvas,nodeId,onVisual]);
  useEffect(()=>{
    if(!copied)return;
    const timer=setTimeout(()=>setCopied(false),1200);
    return ()=>clearTimeout(timer);
  },[copied]);
  async function copy(){
    try {await navigator.clipboard.writeText(html);setCopied(true)}
    catch {setOpen(true);requestAnimationFrame(()=>{field.current?.focus();field.current?.select()})}
  }
  return <div className="ui-dom-source" data-open={open}>
    <div className="ui-css-tools">
      {expanded?<strong>DOM 结构 · 只读</strong>:<button type="button" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'▾':'▸'} DOM 结构</button>}
      {open && <button type="button" disabled={!html} onClick={copy}>{copied?'已复制':'复制 HTML'}</button>}
    </div>
    {open && <textarea ref={field} aria-label="组件 DOM 结构" readOnly spellCheck={false} wrap="soft"
      placeholder="当前节点未渲染可查看的元素" value={html}/>}
  </div>;
}
