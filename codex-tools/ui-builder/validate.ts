import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, relative, isAbsolute, sep } from 'node:path';
import { parseUiDocument } from '../../core/ui-document/uiDocument.ts';
import { inspectNodeCss } from '../../core/ui-document/uiNodeCss.ts';
import { validKey } from '../uiPreviewPresetStore.ts';
import { lookup, runtimeView } from '../../core/ui-document/uiRuntimeView.ts';
import type { UiDocument, UiNode, UiPropertyField } from '../../core/ui-document/uiDocument.types.ts';
import catalog from './component-catalog.json' with {type:'json'};

type Role = 'layout'|'basic'|'control'|'specialized';
type Definition = {
  usage:string; role:Role; label:string; definitionVersion:number; dynamicList:boolean;
  defaultProps:Record<string,unknown>; fields:UiPropertyField[];
  bindings:{key:string}[]; alternatives:string[];
};
const definitions = catalog.components as unknown as Record<string,Definition>;
const getDefinition=(type:string)=>Object.hasOwn(definitions,type)?definitions[type]:undefined;
const publicRoot=fileURLToPath(new URL('../../public/',import.meta.url));
const sharedProps=new Set(('ignoreLayout minWidth minHeight preferredWidth preferredHeight maxWidth maxHeight growX growY shrinkX shrinkY colSpan rowSpan marginLeft marginRight marginTop marginBottom uiRotation uiScaleX uiScaleY uiFlipX uiFlipY uiLockAspect clickThrough sourceRect spriteName listPreviewCount '+catalog.listProps.join(' ')).split(' '));
const references=['navUp','navDown','navLeft','navRight','scrollTarget'];
// Only flag self-contained business views. A single canvas or protocol adapter
// is a legitimate preset, regardless of its ratio of specialized components.
const businessViews=new Set(['combat-turn','combat-player','combat-commands','combat-targets','combat-order','combat-log','combat-monster']);
const record=(v:unknown):v is Record<string,unknown>=>!!v && typeof v==='object' && !Array.isArray(v);
const ids=(v:unknown)=>Array.isArray(v)&&v.every(id=>typeof id==='string' && id.trim());

export type UiIssue={severity:'error'|'warning';code:string;message:string;nodeId?:string;field?:string};
export type ValidationOptions={expectedKey?:string;publicDir?:string;context?:Record<string,unknown>};

function localFileExists(root:string,src:string){
  try{
    const path=resolve(root,decodeURIComponent(src.split(/[?#]/)[0]).replace(/^\.?\//,''));
    const rel=relative(root,path);
    return !isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep)&&statSync(path).isFile();
  }catch{return false}
}

export function validateUI(raw:unknown,options:ValidationOptions={}){
  const issues:UiIssue[]=[];
  const counts={nodes:0,layout:0,basic:0,control:0,specialized:0,unknown:0,bindings:0,lists:0,assets:0};
  const presetKey=options.expectedKey??(record(raw)&&typeof raw.presetKey==='string'?raw.presetKey:'');
  const report=()=>({presetKey,counts,issues,ok:!issues.some(i=>i.severity==='error')});
  const error=(code:string,message:string,nodeId?:string,field?:string)=>issues.push({severity:'error',code,message,nodeId,field});
  const warn=(code:string,message:string,nodeId?:string,field?:string)=>issues.push({severity:'warning',code,message,nodeId,field});

  // Check the original input before the editor's tolerant reader supplies defaults.
  if(!record(raw)||raw.schemaVersion!==2||!record(raw.nodes)||!ids(raw.rootIds)||Array.isArray(raw.components)){
    error('document','需要 V2 文档、nodes 对象和 rootIds 字符串数组');
    return report();
  }
  if(!presetKey || raw.presetKey!==presetKey || !validKey(presetKey))error('key','预设 Key 无效或与索引不一致');
  if(!record(raw.canvas)||!Number.isFinite(raw.canvas.width)||!Number.isFinite(raw.canvas.height)||
    Number(raw.canvas.width)<320||Number(raw.canvas.height)<180)error('canvas','画布宽高至少为 320 × 180');
  for(const key of ['previewContext','metadata']){
    if(raw[key]!==undefined&&!record(raw[key]))error('document',key+' 应为对象',undefined,key);
  }
  for(const [id,n] of Object.entries(raw.nodes)){
    if(!record(n)||!id.trim()||n.id!==id||typeof n.type!=='string'||!ids(n.childIds)||
      !(n.parentId===null || typeof n.parentId==='string' && n.parentId.trim())||!record(n.props)||!record(n.layout)){
      error('node','节点 ID、类型、父子关系、布局或属性格式无效',id);
      continue;
    }
    if(!Number.isInteger(n.definitionVersion)||Number(n.definitionVersion)<1)error('version','组件版本无效',id);
    if(n.bindings!==undefined&&!record(n.bindings))error('bindings','绑定应为对象',id);
    if(n.cssText!==undefined&&typeof n.cssText!=='string')error('css','样式应为文本',id);
    for(const key of ['visible','locked'])if(n[key]!==undefined&&typeof n[key]!=='boolean')error('flag',key+' 应为布尔值',id,key);
    if(n.opacity!==undefined&&(!Number.isFinite(n.opacity)||Number(n.opacity)<0||Number(n.opacity)>1))
      error('opacity','透明度应在 0 到 1 之间',id,'opacity');
    const l=n.layout;
    if(l.zIndex!==undefined&&!Number.isFinite(l.zIndex))error('layout','层级必须为有限数',id,'zIndex');
    if(l.mode==='rect-transform'){
      if(l.relativeTo!==undefined&&l.relativeTo!=='parent'&&l.relativeTo!=='safe-area')
        error('layout','锚点参照系无效',id,'relativeTo');
      for(const field of ['anchorMin','anchorMax','pivot','anchoredPosition','sizeDelta']){
        const p=l[field];
        if(!record(p)||!Number.isFinite(p.x)||!Number.isFinite(p.y))error('layout',field+' 需要有效坐标',id,field);
      }
    }else if(l.mode!=='absolute'||![l.x,l.y,l.width,l.height].every(Number.isFinite)||Number(l.width)<8||Number(l.height)<8)
      error('layout','绝对布局需要有效坐标且宽高至少为 8',id);
  }
  let doc:UiDocument;
  try{doc=parseUiDocument(raw,presetKey)}
  catch(e){error('hierarchy',String(e));return report()}
  for(const id of doc.rootIds)if(!Object.hasOwn(doc.nodes,id)){
    error('hierarchy','根节点不存在',id);
    return report();
  }
  const nodes=Object.values(doc.nodes);
  counts.nodes=nodes.length;
  if(!nodes.length)warn('empty','空白预设尚未添加节点');
  function checkSource(node:UiNode,field:string,source:string){
    if(!source.startsWith('$')){
      if(options.context&&lookup(options.context,source)===undefined)
        warn('source','提供的上下文中找不到 '+source,node.id,field);
      return;
    }
    let child=node;
    while(child.parentId){
      const parent=doc.nodes[child.parentId];
      if(parent.props.listSource&&parent.props.listTemplate===child.id){
        if(/^\$(?:key|index|item(?:\.[^.\s]+)*)$/.test(source))return;
        break;
      }
      child=parent;
    }
    error('scope','列表变量不在有效模板内或语法错误 '+source,node.id,field);
  }
  for(const n of nodes){
    const {id,props:p}=n;
    const d=getDefinition(n.type);
    if(!d){counts.unknown++;error('component','未注册组件 '+n.type,id);continue}
    counts[d.role]++;
    if(n.definitionVersion!==d.definitionVersion)warn('version','目录版本为 '+d.definitionVersion+'，请核对兼容性',id);
    const fields=new Map(d.fields.map(f=>[f.path,f]));
    const known=(key:string)=>fields.has(key)||Object.hasOwn(d.defaultProps,key)||sharedProps.has(key);
    for(const [key,v] of Object.entries(p)){
      const f=fields.get(key);
      if(!known(key))warn('unknown-prop','未声明属性 '+key+'，请核对拼写或扩展用途',id,key);
      if(!f)continue;
      const kind=f.control==='number'?'number':f.control==='checkbox'?'boolean':'string';
      if(typeof v!==kind || (kind==='number'&&!Number.isFinite(v)) || (f.options&&!f.options.some(o=>o.value===v))){
        error('property',key+' 类型或选项无效',id,key);
      }else if(typeof v==='number'&&((f.min!==undefined&&v<f.min)||(f.max!==undefined&&v>f.max))){
        error('range',key+' 超出组件允许范围',id,key);
      }
      if((f.control==='image'||f.control==='font')&&typeof v==='string'&&v&&!/^(?:[a-z]+:|\/\/)/i.test(v)){
        counts.assets++;
        if(!localFileExists(options.publicDir??publicRoot,v))warn('asset',f.label+' 找不到本地资源 '+v,id,key);
      }
    }
    for(const issue of inspectNodeCss(n.cssText??'').issues)error('css','第 '+issue.line+' 行 '+issue.message,id,'cssText');
    for(const key of references){
      const target=p[key];
      if(!target)continue;
      const dest=typeof target==='string'&&Object.hasOwn(doc.nodes,target)?doc.nodes[target]:undefined;
      if(!dest||dest===n||(key==='scrollTarget'?!String(dest.props.viewport).startsWith('scroll'):
        !getDefinition(dest.type)?.fields.some(f=>f.path==='interactable')))
        error('reference',key+' 的目标无效 '+(typeof target==='string'?target:''),id,key);
    }
    if(p.listSource!==undefined&&typeof p.listSource!=='string')
      error('template','列表来源需要字符串路径',id,'listSource');
    if(p.listSource){
      if(typeof p.listSource==='string')checkSource(n,'listSource',p.listSource);
      if(p.listKey!==undefined&&(typeof p.listKey!=='string'||!p.listKey.trim()))
        error('template','列表键需要非空字段名',id,'listKey');
      if(p.listInputs!==undefined&&(!p.listInputs||typeof p.listInputs!=='object'||Array.isArray(p.listInputs)
        ||Object.entries(p.listInputs).some(([key,v])=>!/^[-\w]+\.\w+$/.test(key)||typeof v!=='string'||!v.trim())))
        error('template','条目输入映射需要 实例名.输入名 和数据路径',id,'listInputs');
      if(p.listHideEmpty!==undefined&&typeof p.listHideEmpty!=='boolean')
        error('template','列表空值隐藏开关应为布尔值',id,'listHideEmpty');
      counts.lists++;
      if(!d.dynamicList||typeof p.listSource!=='string'||!p.listSource.trim()||
        typeof p.listTemplate!=='string'||!n.childIds.includes(p.listTemplate))
        error('template','动态列表需要容器、数据路径和直接子节点模板',id,'listTemplate');
    }
    for(const [key,b] of Object.entries(n.bindings??{})){
      counts.bindings++;
      if(!record(b)||typeof b.source!=='string'||!b.source.trim()){
        error('binding-source','绑定来源为空或格式错误',id,key);continue;
      }
      if(key.startsWith('prop:')){
        const prop=key.slice(5);
        if(!prop||prop.startsWith('list')||['__proto__','constructor','prototype'].includes(prop))
          error('binding','禁止绑定属性 '+prop,id,key);
        else if(!known(prop))warn('binding-prop','未声明绑定属性 '+prop,id,key);
      }else if(key!=='visible'&&key!=='enabled'&&!d.bindings.some(f=>f.key===key)){
        error('binding','未声明绑定槽 '+key,id,key);
      }
      checkSource(n,key,b.source);
    }
  }
  if(counts.lists&&!issues.some(i=>i.severity==='error')){
    try{
      const view=runtimeView(doc,options.context??doc.previewContext??{});
      for(const message of view.warnings)warn('preview',message);
    }catch(e){error('preview','动态列表展开失败 '+String(e))}
  }
  const business=nodes.filter(n=>businessViews.has(n.type));
  if(business.length===1 && nodes.every(n=>n===business[0]||n.type==='panel'||n.type==='group')){
    const n=business[0], d=getDefinition(n.type);
    if(d)warn('composition',n.type+' 封装了主要内容。'+d.usage+'。可组合 '+d.alternatives.join(' + '),n.id);
  }
  return report();
}
export type UiReport=ReturnType<typeof validateUI>;

export function assertValidUI(report:UiReport,baseline?:UiReport){
  const existing=new Set(baseline?.issues.filter(i=>i.severity==='error').map(i=>JSON.stringify(i)));
  const errors=report.issues.filter(i=>i.severity==='error'&&!existing.has(JSON.stringify(i)));
  if(errors.length)throw Error(report.presetKey+' 未通过 UI 校验\n'+errors.map(i=>[i.nodeId,i.field,i.message].filter(Boolean).join(' · ')).join('\n'));
}
