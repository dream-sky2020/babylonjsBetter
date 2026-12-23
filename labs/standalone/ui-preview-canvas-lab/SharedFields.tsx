import {useState, type ReactNode, type MouseEvent} from 'react';
import type {UiNode,UiPropertyField as Field} from '@/core/ui-document';
import {InspectorSection} from '@/core/ui/editor-kit';
import {openCommandMenuAtPoint} from '@/core/ui/menu';
import {expression,getValue} from './editing';

let clip:{group:boolean;items:{path:string;control:string;value:unknown}[]}|undefined;

export type InspectorSections = (id:string,open:boolean)=>{open:boolean;id:string;onOpenChange(open:boolean):void};

export function SharedFields({isBound,nodes,groups,defaults,set,patch,section,render,extra,disabled}:{
  isBound(n:UiNode,f:Field):boolean;nodes:UiNode[];groups:Map<string,Field[]>;defaults(n:UiNode):Record<string,unknown>;
  set(n:UiNode,path:string,v:unknown):void;patch(fn:(n:UiNode)=>void):void;
  section:InspectorSections;
  render(field:Field,mixed:boolean,update:(v:unknown)=>void,relative:(s:string)=>void):ReactNode;
  extra:ReactNode;disabled:boolean;
}){
  const [query,setQuery]=useState('');
  const [changed,onlyChanged]=useState(false);
  const [bound,onlyBound]=useState(false);
  const filtering=!!query.trim()||changed||bound;
  const [results,setResults]=useState<Record<string,boolean>>({});
  const groupSection=(group:string)=>{
    const settings=section('props-'+group,group!=='样式'&&group!=='外观');
    return filtering ? {...settings,open:results[group]??true,onOpenChange:(open:boolean)=>setResults(prev=>({...prev,[group]:open}))} : settings;
  };
  const source=nodes[nodes.length-1];
  const read=(n:UiNode,f:Field)=>getValue(n.props,f.path)??getValue(defaults(n),f.path);
  const mixed=(f:Field)=>nodes.some(n=>!Object.is(read(n,f),read(source,f)));
  const assign=(n:UiNode,f:Field,v:unknown)=>set(n,f.path,typeof v==='number'?Math.max(f.min??-Infinity,Math.min(f.max??Infinity,v)):structuredClone(v));
  const menu=(e:MouseEvent,fields:Field[],group:boolean)=>{
    e.preventDefault();e.stopPropagation();
    const copied=clip;
    const pairs=fields.map(f=>({f,item:copied?.items.find(i=>i.control===f.control&&(!group||i.path===f.path))}))
      .filter(({f,item})=>item&&(!f.options||f.options.some(o=>o.value===item.value)));
    openCommandMenuAtPoint(e.clientX,e.clientY,[
      {id:'copy-value',label:group?'复制本组属性':'复制属性值',disabled:fields.some(mixed),action:()=>{
        clip={group,items:fields.map(f=>({path:f.path,control:f.control,value:structuredClone(read(source,f))}))};
      }},
      {id:'paste-value',label:group?'粘贴本组属性':'粘贴属性值',disabled:disabled||copied?.group!==group||!pairs.length,
        action:()=>patch(n=>pairs.forEach(({f,item})=>assign(n,f,item!.value)))},
      {id:'reset-value',label:group?'恢复本组默认值':'恢复默认值',disabled,
        action:()=>patch(n=>fields.forEach(f=>assign(n,f,getValue(defaults(n),f.path))))},
      {id:'copy-path',label:'复制属性路径',action:()=>{void navigator.clipboard.writeText(fields.map(f=>'props.'+f.path).join('\n'));}},
    ],group?fields[0].group??'属性组':fields[0].label);
  };
  return <>
    <InspectorSection title="属性搜索与筛选" subtitle={filtering?'筛选中':undefined} {...section('filter',false)}>
    <div className="prop-filter"><input type="search" placeholder="搜索属性或路径" value={query} onChange={e=>{setResults({});setQuery(e.target.value)}}/>
      {[true,false].map(open=><button key={String(open)} onClick={()=>groups.forEach((_,g)=>groupSection(g).onOpenChange(open))}>{open?'展开':'折叠'}</button>)}
    </div>
    <div className="ui-wrap-actions"><button aria-pressed={changed} onClick={()=>{setResults({});onlyChanged(!changed)}}>仅非默认值</button>
      <button aria-pressed={bound} onClick={()=>{setResults({});onlyBound(!bound)}}>仅绑定项</button></div>
    <small className="hint">右键属性或组标题可复制、粘贴和还原</small>
    </InspectorSection>
    {[...groups].map(([group,all])=>{
      const fields=all.filter(f=>(!changed||nodes.some(n=>!Object.is(read(n,f),getValue(defaults(n),f.path))))&&
        (!bound||nodes.some(n=>isBound(n,f)))&&[group,f.label,f.path].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
      if(!fields.length)return null;
      const settings=groupSection(group);
      return <div key={group} onContextMenu={e=>{if((e.target as Element).closest('.editor-inspector-section-heading'))menu(e,all,true);}}>
        <InspectorSection title={group} subtitle={fields.length+' 项 · ⋯'} {...settings}>
          {group==='切片边距（像素）' && !disabled && nodes.length===1 && extra}
          <fieldset disabled={disabled} className="control-grid ui-shared">
          {fields.map(f=><div key={f.path} onContextMenu={e=>menu(e,[f],false)} title={f.path}>
            {mixed(f)&&<small className="ui-mixed">多个值</small>}
            {render(f,mixed(f),v=>patch(n=>assign(n,f,v)),s=>patch(n=>{
              const v=expression(s,Number(read(n,f)));
              if(v!==undefined)assign(n,f,v);
            }))}
          </div>)}
          </fieldset>
        </InspectorSection>
      </div>;
    })}
  </>;
}
