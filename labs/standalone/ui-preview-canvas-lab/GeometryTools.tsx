import type {MouseEvent} from 'react';
import {openCommandMenuAtPoint} from '@/core/ui/menu';
import {resolveUiNode,setUiNodeWorldRect,type UiDocumentStore,type UiNode} from '@/core/ui-document';
import {managedByParent} from '@/core/ui-document/uiAutoLayout';
import {NumberField} from './Numeric';
import {expression} from './editing';

const transforms=['uiRotation','uiScaleX','uiScaleY','uiFlipX','uiFlipY','uiLockAspect','clickThrough'];
type Kind='布局'|'变换'|'数据绑定';
let copied:{kind:Kind;node:UiNode}|undefined;
export function geometryMenu(e:MouseEvent,kind:Kind,nodes:UiNode[],patch:(fn:(node:UiNode)=>void)=>void){
  if(!(e.target as Element).closest('.editor-inspector-section-heading'))return;
  e.preventDefault();e.stopPropagation();
  const source=copied;
  openCommandMenuAtPoint(e.clientX,e.clientY,[
    {id:'copy-geometry',label:'复制'+kind,disabled:nodes.length!==1,action:()=>{copied={kind,node:structuredClone(nodes[0])};}},
    {id:'paste-geometry',label:'粘贴'+kind,disabled:source?.kind!==kind||(kind==='数据绑定'&&nodes.some(n=>n.type!==source?.node.type)),action:()=>{
      if(!source)return;
      patch(n=>{
        if(kind==='布局')n.layout={...structuredClone(source.node.layout),zIndex:n.layout.zIndex};
        else if(kind==='数据绑定')n.bindings=structuredClone(source.node.bindings);
        else for(const k of transforms){
          if(k in source.node.props)n.props[k]=source.node.props[k];else delete n.props[k];
        }
      });
    }},
  ],kind);
}
export function MultiGeometry({nodes,store}:{nodes:UiNode[];store:UiDocumentStore}){
  const doc=store.getDocument();
  const targets=nodes.filter(n=>!resolveUiNode(doc,n)?.locked);
  const dimensions={width:'宽度',height:'高度',uiRotation:'旋转',uiScaleX:'缩放 X',uiScaleY:'缩放 Y'};
  return <div className="control-grid">{Object.entries(dimensions).map(([key,label])=>{
    const axis=key==='width'||key==='height'?key:undefined;
    const list=targets.filter(n=>!axis||!managedByParent(doc,n)&&!n.props[axis==='width'?'fitWidth':'fitHeight']);
    if(!list.length)return null;
    const values=list.map(n=>axis?resolveUiNode(doc,n)!.layout[axis]:Number(n.props[key]??(key==='uiRotation'?0:1)));
    const min=axis?8:key==='uiRotation'?-Infinity:.01;
    function edit(raw:number|string){
      store.mutate('批量修改'+label,draft=>list.forEach((item,i)=>{
        const n=draft.nodes[item.id];
        const value=Math.max(min,typeof raw==='number'?raw:expression(raw,values[i])??values[i]);
        if(!axis){n.props[key]=value;return;}
        const old=resolveUiNode(draft,n)!.layout;
        const ratio=n.props.uiLockAspect?value/old[axis]:1;
        const width=axis==='width'?value:old.width*ratio,height=axis==='height'?value:old.height*ratio;
        const pivot=n.layout.mode==='absolute'?{x:0,y:0}:n.layout.pivot;
        setUiNodeWorldRect(draft,n,{width,height,x:old.x+(old.width-width)*pivot.x,y:old.y+(old.height-height)*pivot.y});
      }));
    }
    return <NumberField key={key} label={label} min={min} step={key.startsWith('uiScale') ? .05:1} value={values.every(v=>v===values[0])?values[0]:''} onChange={edit} relative={edit}/>;
  })}</div>;
}
