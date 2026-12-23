import {useEffect,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {parseUiDocument,copyUiNodes,removeUiNodes,pasteUiNodes,canRemoveUiNodes,resolveUiNode,type UiDocument,type UiDocumentStore} from '@/core/ui-document';
import {UiDocumentView} from '@/core/ui-document/UiDocumentView';
import type {UiDefinitionRegistry} from '@/core/ui-document/uiDefinition.registry';
import {diagnose,refs,validKey} from './editing';
import {publicPaths} from './VisualControls';

export function WindowPanel({title,close,children}:{title:string;close():void;children:ReactNode}){
  const ref=useRef<HTMLDialogElement>(null);
  const dragging=useRef(false);
  useEffect(()=>{
    const element=ref.current!;
    element.showModal();
    function restore(){
      if(!dragging.current)return;
      dragging.current=false;
      if(element.isConnected&&!element.open)element.showModal();
    }
    document.addEventListener('dragend',restore);
    return ()=>document.removeEventListener('dragend',restore);
  },[]);
  return createPortal(<dialog className="ui-tools-dialog large" onClose={()=>{if(!dragging.current&&!ref.current?.open)close();}} ref={ref}
    onDragStart={event=>{if(event.dataTransfer.types.includes('application/x-ui-image')){
      dragging.current=true;requestAnimationFrame(()=>{if(dragging.current)ref.current?.close();});
    }}}>
    <header>
      <strong>{title}</strong>
      <button className="ui-tools-close" type="button" aria-label="关闭" title="关闭 (Esc)" onClick={close}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none">
          <path d="M3 3 15 15 M15 3 3 15" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      </button>
    </header>
    <div className="ui-tools-content">{children}</div>
  </dialog>,document.body);
}
export function useList(key:string){
  const [items,set]=useState<string[]>(()=>{try{const a=JSON.parse(localStorage.getItem(key)??'[]');return Array.isArray(a)?a:[];}catch{return [];}});
  return [items,(next:string[])=>{set(next);try{localStorage.setItem(key,JSON.stringify(next));}catch{/* session only */}}] as const;
}
export function download(data:unknown,name:string){
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download=name+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
}
type Stores=Map<string,UiDocumentStore>;
type Common={stores:Stores;active:string;close():void;open(key:string,ids?:string[]):void};
function Tile({doc,registry}:{doc:UiDocument;registry:UiDefinitionRegistry}){
  const scale=Math.min(190/doc.canvas.width,104/doc.canvas.height);
  return <div className="ui-thumbnail" inert><UiDocumentView registry={registry} mode="edit" document={doc}
    style={{transform:'scale('+scale+')',transformOrigin:'top left',pointerEvents:'none'}}/></div>;
}
export function Library({stores,active,close,open,create,registry,recent}:Common&{
  create(doc:UiDocument):void;registry:UiDefinitionRegistry;recent:string[];
}){
  const [q,search]=useState('');
  const [filter,choose]=useState('');
  const [favorites,save]=useList('uiLab.favorites');
  const [key,select]=useState(active);
  const [error,warn]=useState('');
  const [copyKey,rename]=useState('');
  const [limit,more]=useState(12);
  const file=useRef<HTMLInputElement>(null);
  const selected=stores.get(key)!;
  const doc=selected.getDocument();
  const list=[...stores.values()].map(s=>s.getDocument());
  const folders=Array.from(new Set(list.map(d=>String(d.metadata?.folder??'')).filter(Boolean)));
  const visible=list.filter(d=>Boolean(d.metadata?.archived)===(filter==='archive')&&[d.name,d.presetKey,d.metadata?.folder].join(' ').toLowerCase().includes(q.toLowerCase())&&
    (!filter||filter==='archive'|| (filter==='★'?favorites.includes(d.presetKey):filter==='recent'?recent.includes(d.presetKey):filter==='dirty'?stores.get(d.presetKey)?.dirty:filter===d.metadata?.folder)));
  if(filter==='recent')visible.sort((a,b)=>recent.indexOf(a.presetKey)-recent.indexOf(b.presetKey));
  const add=(next:UiDocument)=>{
    if(!validKey(next.presetKey,[...stores.keys()])){warn('Key 无效或重复，请填写新的英文、数字、短横线或下划线组合。');return;}
    create(next);close();
  };
  return <WindowPanel title={'UI 预设管理器 · '+visible.length+'/'+list.length} close={close}>
    <div className="tools-bar">
      <input autoFocus type="search" value={q} placeholder="名称、Key 或分组" onChange={e=>search(e.target.value)}/>
      <select value={filter} onChange={e=>choose(e.target.value)}><option value="">全部分组</option><option value="★">收藏</option><option value="recent">最近打开</option><option value="dirty">未保存</option><option value="archive">已归档</option>
        {folders.map(f=><option key={f}>{f}</option>)}</select>
      <button onClick={()=>file.current?.click()}>导入 JSON</button>
      <input ref={file} hidden type="file" accept=".json" onChange={async e=>{
        const f=e.target.files?.[0];e.target.value='';if(!f)return;
        try{const next=parseUiDocument(JSON.parse(await f.text()));if(copyKey.trim())next.presetKey=copyKey.trim();add(next);}catch(err){warn(String(err));}
      }}/>
    </div>
    <div className="tools-body"><section className="tools-grid">{visible.slice(0,limit).map(d=>{
      const id=d.presetKey, star=favorites.includes(id);
      return <article key={id} data-current={id===key}>
        <div role="button" tabIndex={0} className="tool-card" onKeyDown={e=>{if(e.key==='Enter'){open(id);close();}}} onClick={()=>select(id)} onDoubleClick={()=>{open(id);close();}}>
          <Tile doc={d} registry={registry}/><strong>{stores.get(id)?.dirty?'● ':''}{d.name}</strong>
          <span>{id} · {Object.keys(d.nodes).length} 节点 · {diagnose(d,t=>registry.get(t),publicPaths).size} 异常</span>
        </div>
        <button className="star-btn" aria-label="收藏" onClick={()=>save(star?favorites.filter(k=>k!==id):[id,...favorites])}>{star?'★':'☆'}</button>
      </article>;
    })}{visible.length>limit&&<button onClick={()=>more(limit+12)}>加载更多</button>}</section>
    <aside key={key}><strong>{key}</strong><span>{doc.canvas.width} × {doc.canvas.height}</span>
      <label>显示名称<input value={doc.name} onChange={e=>selected.mutate('重命名预设',d=>{d.name=e.target.value;})}/></label>
      <label>分组路径<input placeholder="战斗/角色" value={String(doc.metadata?.folder??'')} onChange={e=>selected.mutate('调整预设分组',d=>{d.metadata={...d.metadata,folder:e.target.value};})}/></label>
      <button className="primary" onClick={()=>{open(key);close();}}>打开预设</button>
      <button onClick={()=>download(doc,key)}>导出 JSON</button>
      <button onClick={()=>selected.mutate('切换归档',d=>{d.metadata={...d.metadata,archived:!d.metadata?.archived};})}>{doc.metadata?.archived?'恢复到预设列表':'归档（保留运行时引用）'}</button>
      <hr/><label>新 Key（导入时可选）<input value={copyKey} onChange={e=>rename(e.target.value)}/></label>
      <button onClick={()=>add({...doc,name:doc.name+' 副本',presetKey:copyKey.trim()||key+'_copy'})}>创建独立副本</button>
      <button onClick={()=>add({schemaVersion:2,name:'新界面',presetKey:copyKey.trim()||'new_ui',canvas:{...doc.canvas},rootIds:[],nodes:{}})}>同尺寸新建空白</button>
      <span>更换 Key 可通过创建独立副本完成，旧 Key 保留。改动在工作台保存后写入。双击卡片直接打开。</span>{error&&<p role="alert">{error}</p>}
    </aside></div>
  </WindowPanel>;
}

export function Migrate({stores,active,close,open,ids}:Common&{ids:string[]}){
  const source=stores.get(active)!;
  const doc=source.getDocument();
  const other=[...stores.keys()].filter(k=>k!==active);
  const [key,select]=useState(other[0]);
  const [parent,setParent]=useState('');
  const [position,setPosition]=useState('relative');
  const target=stores.get(key);
  const clip=copyUiNodes(doc,ids);
  if(!target||!clip)return <WindowPanel title="迁移子树" close={close}>请选择节点并先创建目标预设。</WindowPanel>;
  const dest=target.getDocument();
  const crossing=Object.values(doc.nodes).flatMap(n=>refs.flatMap(k=>{
    const id=n.props[k];return typeof id==='string'&&id&&!!clip.nodes[n.id]!==!!clip.nodes[id]?[n.name+' · '+k+' → '+id]:[];
  }));
  function transfer(move:boolean){
    if(!target||!clip)return;
    if(move&&!window.confirm('将从源预设移除选区。撤销或重做时将同时更新两个预设。继续？'))return;
    let roots:string[]=[];
    const center=position==='center'?(parent?undefined:{x:dest.canvas.width/2,y:dest.canvas.height/2}):{x:clip.bounds.x+clip.bounds.width/2,y:clip.bounds.y+clip.bounds.height/2};
    if(center&&position==='relative'){center.x*=dest.canvas.width/doc.canvas.width;center.y*=dest.canvas.height/doc.canvas.height;}
    target.mutate('从 '+active+' 迁入节点',draft=>{
      roots=pasteUiNodes(draft,clip,parent||null,center,move);

    });
    if(move)source.mutate('移动到 '+key,d=>removeUiNodes(d,ids));
    if(move)source.linkMove(target);
    open(key,roots);close();
  }
  return <WindowPanel title={'迁移子树 · '+Object.keys(clip.nodes).length+' 节点'} close={close}>
    <div className="tools-form"><label>目标预设<select value={key} onChange={e=>{select(e.target.value);setParent('');}}>{other.map(k=><option key={k} value={k}>{stores.get(k)!.getDocument().name} · {k}</option>)}</select></label>
    <label>目标父节点<select value={parent} onChange={e=>setParent(e.target.value)}><option value="">画布根节点</option>{Object.values(dest.nodes).map(n=><option key={n.id} disabled={resolveUiNode(dest,n)?.locked} value={n.id}>{n.name} · {n.id}</option>)}</select></label>
    <label>定位<select value={position} onChange={e=>setPosition(e.target.value)}><option value="relative">按画布比例迁移中心位置</option><option value="world">原始像素位置</option><option value="center">目标居中</option></select></label>
    <p>内部引用随节点迁移。自动布局由目标父级决定。请保存全部以提交两侧改动。</p>
    {crossing.length>0&&<p role="alert">选区边界存在引用，请核对目标 ID，避免同名误连或失效。{crossing.join('、')}</p>}
    <div className="tools-bar"><button className="primary" onClick={()=>transfer(false)}>复制到目标</button>
    <button disabled={!canRemoveUiNodes(doc,ids)} onClick={()=>transfer(true)}>移动到目标</button></div></div>
  </WindowPanel>;
}
