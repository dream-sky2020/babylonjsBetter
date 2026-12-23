import type { UiDocument,UiNode,UiPropertyField } from '@/core/ui-document';

export function expression(raw:string, base:number):number|undefined {
  const input=raw.replace(/\s+/g,'');
  const relative=input.match(/^([+*/-])=/)?.[1];
  const source=relative?input.slice(2):input;
  if(!source || source.length>100)return;
  let i=0;
  function atom():number {
    if(source[i]==='-'){ i++; return -atom(); }
    if(source[i]==='('){ i++;const n=sum();return source[i++]===')'?n:NaN; }
    const token=source.slice(i).match(/^(?:\d+\.?\d*|\.\d+)/)?.[0];
    if(!token)return NaN;
    i+=token.length;return Number(token);
  }
  function product(){
    let n=atom();
    while(source[i]==='*'||source[i]==='/')n=source[i++]==='*'?n*atom():n/atom();
    return n;
  }
  function sum(){
    let n=product();
    while(source[i]==='+'||source[i]==='-')n=source[i++]==='+'?n+product():n-product();
    return n;
  }
  const n=sum();
  const v=relative==='+'?base+n:relative==='-'?base-n:relative==='*'?base*n:relative==='/'?base/n:n;
  if(i===source.length && Number.isFinite(v))return +v.toFixed(6);
}

export const getValue=(props:Record<string,unknown>,path:string)=>path.split('.').reduce<unknown>((v,k)=>v&&typeof v==='object'?(v as Record<string,unknown>)[k]:undefined,props);
export const normalizedPath=(path:string)=>{
  try{return decodeURIComponent(path.split(/[?#]/)[0]).replace(/^\.?\//,'');}catch{return path;}
};
export const refs=['navUp','navDown','navLeft','navRight','scrollTarget'];
type Definition=(type:string)=>{fields:UiPropertyField[];component?:unknown}|undefined;
export function diagnose(doc:UiDocument,definition:Definition,assets:Set<string>){
  const errors=new Map<string,string[]>();
  for(const n of Object.values(doc.nodes)){
    const problems:string[]=[];
    const d=definition(n.type);
    if(!d?.component)problems.push('未注册 React 组件：'+n.type);
    for(const f of d?.fields??[]){
      if(f.control!=='image'&&f.control!=='font')continue;
      const src=getValue(n.props,f.path);
      if(typeof src==='string'&&src && !/^(?:[a-z]+:|\/\/)/i.test(src)&&!assets.has(normalizedPath(src)))
        problems.push(f.label+'不存在：'+src);
    }
    if(n.props.listSource&&!n.childIds.includes(String(n.props.listTemplate)))problems.push('列表条目必须是直接子节点');
    for(const key of refs){
      const id=n.props[key];
      if(typeof id!=='string'||!id)continue;
      const target=doc.nodes[id];
      if(!target)problems.push(key+' 引用丢失：'+id);
      else if(id===n.id || (key==='scrollTarget'?!String(target.props.viewport).startsWith('scroll'):!definition(target.type)?.fields.some(f=>f.path==='interactable')))
        problems.push(key+' 目标无效：'+id);
    }
    if(problems.length)errors.set(n.id,problems);
  }
  return errors;
}

export function expandBranch(nodes:Record<string,UiNode>,id:string,current:Set<string>) {
  const next=new Set(current);
  function visit(key:string){const node=nodes[key];if(node?.childIds.length){next.add(key);node.childIds.forEach(visit);}}
  visit(id);return next;
}
export function validKey(key:string,keys:string[]){
  return /^[a-zA-Z0-9_-]+$/.test(key)&&!/^(index|__proto__|constructor|prototype|con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(key)&&!keys.some(k=>k.toLowerCase()===key.toLowerCase());
}
