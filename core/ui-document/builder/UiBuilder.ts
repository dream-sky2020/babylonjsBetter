import { parseUiDocument } from '../uiDocument.ts';
import { duplicateUiSubtree, reparentUiNode } from '../uiDocument.hierarchy.ts';
import { canRemoveUiNodes, removeUiNodes } from '../uiDocument.clipboard.ts';
import { applyUiAnchorPreset, getUiLayoutParentRect, setUiNodeWorldRect } from '../uiDocument.layout.ts';
import { inspectNodeCss, setNodeStyle } from '../uiNodeCss.ts';
import type { UiBinding, UiDocument, UiCanvasSettings, UiNode } from '../uiDocument.types.ts';

type Props = Record<string, unknown>;
type Rect = [x:number, y:number, width:number, height:number];
type Component = {
  label:string;
  definitionVersion:number;
  defaultSize:{width:number; height:number};
  defaultProps:Props;
  bindings:readonly {key:string}[];
  autoLayout:boolean;
  dynamicList:boolean;
};
export type UiOptions = {
  name?:string;
  canvas?:Partial<UiCanvasSettings>;
  previewContext?:Props;
  metadata?:Props;
};
export type NodeOptions = {
  id?:string;
  name?:string;
  rect?:Rect;
  zIndex?:number;
  props?:Props;
  css?:string;
  bindings?:Record<string,string | UiBinding>;
  visible?:boolean;
  locked?:boolean;
  opacity?:number;
};

export interface UiNodeBuilder<T extends string> {
  readonly id:string;
  snapshot():UiNode;
  patch(fields:{name?:string;note?:string;visible?:boolean;opacity?:number;zIndex?:number;props?:Props}):this;
  setStyle(property:string,value:string,selector?:string):this;
  unbind(key:string):this;
  add(type:T, options?:NodeOptions | string): UiNodeBuilder<T>;
  rect(...rect:Rect):this;
  anchor(x:number, y:number, maxX?:number, maxY?:number):this;
  props(values:Props):this;
  css(text:string):this;
  bind(key:string, source:string, fallback?:unknown):this;
  flow(mode:'free'|'vertical'|'horizontal'|'grid', gap?:number):this;
  list(source:string, template:UiNodeBuilder<T>, key?:string):this;
}

// Definitions are injected, so construction does not import React, Vite or the filesystem.
export function createUiBuilder<T extends string>(catalog:Record<T,Component>, presetKey:string, options:UiOptions={}) {
  const doc = parseUiDocument({...options, schemaVersion:2, presetKey, rootIds:[], nodes:{}});
  return editUiBuilder(catalog,doc);
}

export function editUiBuilder<T extends string>(catalog:Record<T,Component>, document:UiDocument) {
  const doc=parseUiDocument(document);
  const anchors = new Map<string, [number,number,number,number]>();
  const owners = new WeakMap<UiNodeBuilder<T>,UiNode>();
  const counters = new Map<string,number>();

  function lookup(id:string){
    if(!Object.hasOwn(doc.nodes,id))throw Error('节点不存在：'+id);
    return doc.nodes[id];
  }
  function editable(node:UiNode){
    if(doc.nodes[node.id]!==node)throw Error('节点已移除：'+node.id);
    for(let n:UiNode|null=node;n;n=n.parentId?lookup(n.parentId):null){
      if(n.locked)throw Error('节点或父级已锁定：'+n.id);
    }
  }

  function add(parent:UiNode|null,type:T,input:NodeOptions|string={}):UiNodeBuilder<T> {
    if(parent)editable(parent);
    if(!Object.hasOwn(catalog,type)) throw Error('未知 UI 组件 '+type);
    const def = catalog[type];
    const opts = typeof input==='string' ? {name:input} : input;
    let id = opts.id;
    if(id===undefined){
      let index = counters.get(type) ?? 0;
      do { id = type+'-'+(++index); } while(Object.hasOwn(doc.nodes,id));
      counters.set(type,index);
    }
    if(!id.trim() || id in doc.nodes) throw Error('重复或无效的节点 ID '+id);
    const siblings = parent?.childIds ?? doc.rootIds;
    const opacity = opts.opacity ?? 1, zIndex = opts.zIndex ?? (1 + siblings.reduce((z,key)=>Math.max(z,doc.nodes[key].layout.zIndex),-1));
    if(!Number.isFinite(opacity) || opacity<0 || opacity>1 || !Number.isFinite(zIndex))
      throw Error(id+' 的透明度或层级无效');
    const node:UiNode = {
      id,type,definitionVersion:def.definitionVersion,name:opts.name ?? def.label,
      parentId:parent?.id ?? null,childIds:[],visible:opts.visible ?? true,locked:opts.locked ?? false,opacity,
      layout:{mode:'absolute',x:0,y:0,...def.defaultSize,zIndex},
      props:structuredClone({...def.defaultProps,...opts.props}),
    };
    const handle=wrap(node,true);
    if(opts.rect) handle.rect(...opts.rect);
    if(opts.css) handle.css(opts.css);
    for(const [key,binding] of Object.entries(opts.bindings??{})){
      if(typeof binding==='string') handle.bind(key,binding);
      else handle.bind(key,binding.source,binding.fallback);
    }
    doc.nodes[id]=node;
    siblings.push(id);
    return wrap(node);
  }

  function wrap(node:UiNode,initializing=false):UiNodeBuilder<T>{
    const id=node.id;
    const def=Object.hasOwn(catalog,node.type)?catalog[node.type as T]:undefined;
    const guard=()=>{if(!initializing)editable(node)};
    const handle:UiNodeBuilder<T> = {
      id,
      snapshot(){
        if(doc.nodes[node.id]!==node)throw Error('节点已移除：'+node.id);
        return structuredClone(node);
      },
      patch(fields){
        guard();
        const {name,note,visible,opacity,zIndex,props}=fields;
        if(opacity!==undefined && (!Number.isFinite(opacity)||opacity<0||opacity>1))throw Error('透明度无效');
        if(zIndex!==undefined && !Number.isFinite(zIndex))throw Error('层级无效');
        if(props)this.props(props);
        if(name!==undefined)node.name=name;
        if(note!==undefined)node.note=note;
        if(visible!==undefined)node.visible=visible;
        if(opacity!==undefined)node.opacity=opacity;
        if(zIndex!==undefined)node.layout.zIndex=zIndex;
        return this;
      },
      setStyle(property,value,selector){
        return this.css(setNodeStyle(node.cssText??'',property,value,selector));
      },
      unbind(key){
        guard();
        if(node.bindings && Object.hasOwn(node.bindings,key)){
          delete node.bindings[key];
          if(!Object.keys(node.bindings).length)delete node.bindings;
        }
        return this;
      },
      add(child,settings){return add(node,child,settings)},
      rect(x,y,width,height){
        guard();
        if(![x,y,width,height].every(Number.isFinite) || width<8 || height<8)
          throw Error(node.id+' 的坐标须为有限数，宽高至少为 8');
        if(node.layout.mode==='rect-transform'){
          const parent=getUiLayoutParentRect(doc,node)!;
          setUiNodeWorldRect(doc,node,{x:parent.x+x,y:parent.y+y,width,height});
        }else Object.assign(node.layout,{x,y,width,height});
        return this;
      },
      anchor(x,y,maxX=x,maxY=y){
        guard();
        if(![x,y,maxX,maxY].every(n=>Number.isFinite(n)&&n>=0&&n<=1) || x>maxX || y>maxY)
          throw Error(node.id+' 的锚点范围无效');
        anchors.set(node.id,[x,y,maxX,maxY]);
        return this;
      },
      props(values){
        guard();
        node.props={...node.props,...structuredClone(values)};
        return this;
      },
      css(text){
        guard();
        const issue=inspectNodeCss(text).issues[0];
        if(issue) throw Error(node.id+' CSS 第 '+issue.line+' 行 '+issue.message);
        if(text) node.cssText=text;
        else delete node.cssText;
        return this;
      },
      bind(key,source,fallback){
        guard();
        const generic = key==='visible' || key==='enabled' ||
          /^prop:(?!list|__proto__$|prototype$|constructor$)[\w-]+$/.test(key);
        if(!generic && !def?.bindings.some(field=>field.key===key))
          throw Error(node.id+' 未声明绑定槽 '+key);
        if(!source.trim()) throw Error(node.id+' 绑定来源为空');
        const binding={...node.bindings?.[key],source};
        if(fallback!==undefined)binding.fallback=structuredClone(fallback);
        (node.bindings ??= {})[key]=binding;
        return this;
      },
      flow(mode,gap){
        if(!def?.autoLayout) throw Error(node.id+' 不支持自动布局');
        if(gap!==undefined && (!Number.isFinite(gap)||gap<0)) throw Error(node.id+' 的间距无效');
        return this.props(gap===undefined?{flow:mode}:{flow:mode,gapX:gap,gapY:gap});
      },
      list(source,template,key='id'){
        if(!def?.dynamicList || owners.get(template)!==doc.nodes[template.id] || !node.childIds.includes(template.id))
          throw Error(node.id+' 的列表模板必须是当前容器的直接子节点');
        if(!source.trim() || !key.trim()) throw Error(node.id+' 的列表来源或键为空');
        return this.props({listSource:source,listTemplate:template.id,listKey:key});
      },
    };
    owners.set(handle,node);
    return handle;
  }

  function subtree(id:string){
    const node=lookup(id);
    if(!canRemoveUiNodes(doc,[id]))throw Error('节点或子节点已锁定：'+id);
    return node;
  }
  function protectReferences(id:string, moving=false){
    const removed = new Set<string>();
    function visit(key:string){removed.add(key);lookup(key).childIds.forEach(visit)}
    visit(id);
    for(const n of Object.values(doc.nodes)){
      if(removed.has(n.id))continue;
      for(const key of moving?['listTemplate']:['listTemplate','navUp','navDown','navLeft','navRight','scrollTarget']){
        const target=n.props[key];
        if(typeof target==='string' && removed.has(target)) throw Error(n.id+' 的 '+key+' 仍引用 '+target);
      }
    }
    return removed;
  }

  return {
    setMetadata(key:string,value:unknown){
      doc.metadata = {...doc.metadata,[key]:structuredClone(value)};
    },
    find(id:string){return wrap(lookup(id))},
    findAllByType(type:T){return Object.values(doc.nodes).filter(n=>n.type===type).map(n=>wrap(n))},
    move(id:string,parentId:string|null,keepWorldPosition=true){
      const node=subtree(id);
      if(parentId!==null)editable(lookup(parentId));
      if(node.parentId!==parentId)protectReferences(id,true);
      reparentUiNode(doc,id,parentId,keepWorldPosition);
      return wrap(node);
    },
    clone(id:string){
      editable(lookup(id));
      const copyId=duplicateUiSubtree(doc,id);
      function copyAnchors(source:string,target:string){
        const pending=anchors.get(source);
        if(pending)anchors.set(target,pending);
        lookup(source).childIds.forEach((child,i)=>copyAnchors(child,lookup(target).childIds[i]));
      }
      copyAnchors(id,copyId);
      return wrap(lookup(copyId));
    },
    remove(id:string){
      subtree(id);
      const removed=protectReferences(id);
      removeUiNodes(doc,[id]);
      for(const key of removed)anchors.delete(key);
    },
    add(type:T,settings?:NodeOptions|string){return add(null,type,settings)},
    build():UiDocument {
      // Resolve anchors against final parent sizes. Never mutate a previous build.
      const result = parseUiDocument(doc);
      for(const [id,[x,y,maxX,maxY]] of anchors){
        applyUiAnchorPreset(result,result.nodes[id],{x,y},{x:maxX,y:maxY});
      }
      return result;
    },
  };
}
