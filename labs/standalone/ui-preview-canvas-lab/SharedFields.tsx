import {useState, type ReactNode, type MouseEvent} from 'react';
import type {UiNode,UiPropertyField as Field} from '@/core/ui-document';
import {InspectorSection} from '@/core/ui/editor-kit';
import {openCommandMenuAtPoint} from '@/core/ui/menu';
import {expression,getValue} from './editing';

let clip:{group:boolean;items:{path:string;control:string;value:unknown}[]}|undefined;

export type InspectorSections = (id:string,open:boolean)=>{open:boolean;id:string;onOpenChange(open:boolean):void};

type FieldArea = 'content' | 'legacy' | 'layout' | 'settings';
type FieldSlots = Record<FieldArea, ReactNode> & { contentMenu(e:MouseEvent):void };

const appearanceGroups = new Set(['外观','样式','内边距','文字描边','效果','阴影','背景','渐变','边框','圆角','按钮状态']);
const appearancePaths = new Set(['fill','stroke','textColor','accent','fontSize','iconSize','cornerRadius','strokeWidth','pixelated']);
const contentPaths = new Set(['content','src','placeholder','options','value','maximum','minimum','checked']);

// This only routes existing controls. Field definitions, visibility and setters stay in the registry.
function areaOf(group: string, field: Field): FieldArea {
  if (['布局','子节点布局'].includes(group)) return 'layout';
  if (group === '字体') return ['fontAsset','autoSize','minFontSize'].includes(field.path) ? 'settings' : 'legacy';
  if (group === '排版') return ['vertical','maxLines','overflow','wrap','preserveLines'].includes(field.path) ? 'settings' : 'legacy';
  if (group === '图片' && field.path === 'imageMode') return 'settings';
  if (appearanceGroups.has(group) || appearancePaths.has(field.path) || field.control === 'color') return 'legacy';
  if (group === '内容' || group === '数值' || contentPaths.has(field.path)) return 'content';
  return 'settings';
}

export function SharedFields({children,isBound,nodes,groups,defaults,set,patch,section,render,extra,disabled}:{
  children(slots: FieldSlots): ReactNode;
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
  const areas: Record<FieldArea, ReactNode[]> = { content: [], legacy: [], layout: [], settings: [] };
  const matches: ReactNode[] = [];
  for (const [group, all] of groups) {
    const parts = new Map<FieldArea, Field[]>();
    for (const field of all) {
      const area = areaOf(group, field);
      if (!parts.has(area)) parts.set(area, []);
      parts.get(area)!.push(field);
    }
    for (const [area, subset] of parts) {
      const fields = subset.filter(f => (!changed || nodes.some(n => !Object.is(read(n,f),getValue(defaults(n),f.path)))) &&
        (!bound || nodes.some(n => isBound(n,f))) &&
        [group,f.label,f.path].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
      if (!fields.length) continue;
      const id = area + '-' + group;
      const body = <>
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
      </>;
      const heading = group === '布局' ? '容器布局' : group;
      const block = <div key={id} onContextMenu={e=>{
        if ((e.target as Element).closest('.editor-inspector-section-heading')) menu(e,subset,true);
      }}>
        <InspectorSection title={heading} subtitle={fields.length+' 项'} {...(filtering ? {} : section(id,true))}>
          {body}
        </InspectorSection>
      </div>;
      if (filtering) matches.push(block);
      else areas[area].push(area === 'content' && group === '内容' ? <div key={id}>{body}</div> : block);
    }
  }
  const reset = () => { setQuery(''); onlyChanged(false); onlyBound(false); };
  return <>
    <div className="ui-field-search">
      <input type="search" aria-label="搜索属性或路径" placeholder="搜索属性或路径" value={query} onChange={e=>setQuery(e.target.value)}/>
      <button type="button" aria-pressed={changed} onClick={()=>onlyChanged(!changed)}>非默认</button>
      <button type="button" aria-pressed={bound} onClick={()=>onlyBound(!bound)}>已绑定</button>
      {filtering && <button type="button" onClick={reset} aria-label="清除筛选">×</button>}
    </div>
    {filtering ? (matches.length ? matches : <p className="hint">没有匹配的属性</p>) : children({
      contentMenu: e => {
        const fields = groups.get('内容');
        if (fields?.length && (e.target as Element).closest('.editor-inspector-section-heading')) menu(e,fields,true);
      },
      content: areas.content.length ? areas.content : null,
      layout: areas.layout.length ? areas.layout : null,
      settings: areas.settings.length ? areas.settings : null,
      legacy: areas.legacy.length ? areas.legacy : null,
    })}
  </>;
}
