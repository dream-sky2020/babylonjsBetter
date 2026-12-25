import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cloneDialogueEditorDocument, createDialogueEditorDocument } from '@/core/dialogue-map/dialogueMap';
import type { DialogueEditorDocument as Preset, DialogueEditorDocumentLibrary as Library } from '@/core/dialogue-map/dialogueMap.types';
import './dialogue-library.css';

type Props = {
  library: Library;
  active: string;
  changed: ReadonlySet<string>;
  invalid: Map<string,string>;
  busy: boolean;
  importButton: ReactNode;
  reload(): void;
  open(preset: Preset): void;
  preview(preset: Preset): void;
  download(preset: Preset): void;
  add(preset: Preset): void;
  update(change: (library: Library) => Library): void;
  remove(preset: Preset): void;
};
type Editor = { mode: '新建预设' | '复制预设' | '编辑预设' | '新建分类' | '编辑分类'; folder: string; preset?: Preset };
const inside = (path: string, root: string) => path === root || path.startsWith(root + '/');
const parent = (path: string) => path.split('/').slice(0,-1).join('/');
const storageKey = 'dialogue-map-canvas-lab:library:v1';
function preferences() {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    const strings = (list: unknown): string[] => Array.isArray(list) ? list.filter(v => typeof v === 'string') : [];
    return { preview: !!data.preview, closed: strings(data.closed), folders: strings(data.folders), hidden: !!data.hidden };
  } catch { return { preview:false, closed:[] as string[], folders:[] as string[], hidden:false }; }
}

export function DialoguePresetLibrary(props: Props) {
  const [prefs, setPrefs] = useState(preferences);
  const [resultClosed, foldResults] = useState<string[]>([]);
  const [query, search] = useState('');
  const [category, filter] = useState('');
  const [tag, setTag] = useState('');
  const [editor, edit] = useState<Editor>();
  const [error, setError] = useState('');
  const [menu, setMenu] = useState<{ x:number; y:number; folder:string; preset?:Preset }>();
  const [hover, setHover] = useState<string>();
  useEffect(() => { try { localStorage.setItem(storageKey, JSON.stringify(prefs)); } catch { /* session only */ } }, [prefs]);
  useEffect(() => {
    if (!menu) return;
    const dismiss = () => setMenu(undefined);
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') dismiss(); };
    window.addEventListener('pointerdown',dismiss);
    window.addEventListener('keydown',escape);
    window.addEventListener('resize',dismiss);
    return () => {
      window.removeEventListener('pointerdown',dismiss);
      window.removeEventListener('keydown',escape);
      window.removeEventListener('resize',dismiss);
    };
  }, [menu]);

  const items = Object.values(props.library);
  const folders = new Set<string>(['']);
  for (let path of [...prefs.folders, ...items.map(p => p.category ?? '')]) {
    while (path && !folders.has(path)) { folders.add(path); path = parent(path); }
  }
  const dirs = [...folders].sort((a,b) => a.localeCompare(b,'zh-CN'));
  const tags = [...new Set(items.flatMap(p => p.tags ?? []))].sort();
  const selected = category === '/' || folders.has(category) ? category : '';
  const selectedTag = tags.includes(tag) ? tag : '';
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const groups = new Map<string,Preset[]>();
  const counts = new Map<string,number>();
  let total = 0;
  for (const p of items) {
    const dir = p.category ?? '';
    if (selected === '/' ? dir : selected && !inside(dir,selected)) continue;
    if (selectedTag && !p.tags?.includes(selectedTag)) continue;
    const text = [p.name,p.presetKey,dir,p.description,...p.tags ?? []].join(' ').toLowerCase();
    if (!words.every(w => text.includes(w))) continue;
    total++;
    if (!groups.has(dir)) groups.set(dir,[]);
    groups.get(dir)!.push(p);
    for (let path = dir;; path = parent(path)) {
      counts.set(path,(counts.get(path) ?? 0)+1);
      if (!path || !parent(path)) break;
    }
  }
  const reset = (dir = '') => {
    search(''); filter(''); setTag('');
    setPrefs(old => ({ ...old, hidden:false, closed:old.closed.filter(path => !inside(dir,path)) }));
  };
  const context = (event: MouseEvent, folder: string, preset?: Preset) => {
    event.preventDefault(); event.stopPropagation();
    setMenu({x:Math.max(0,Math.min(event.clientX,window.innerWidth-172)),y:Math.max(0,Math.min(event.clientY,window.innerHeight-222)),folder,preset});
  };
  const start = (mode: Editor['mode'],folder = '',preset?: Preset) => { setError(''); edit({mode,folder,preset}); };
  const move = (key: string, folder: string) => {
    const p = props.library[key];
    if (!Object.hasOwn(props.library,key) || !p || (p.category ?? '') === folder) return;
    props.update(all => ({ ...all,[key]:{...all[key],category:folder} }));
    reset(folder);
  };
  const submit = (form: HTMLFormElement) => {
    if (!editor) return;
    const data = new window.FormData(form);
    const field = (key:string) => String(data.get(key) ?? '').trim();
    const folder = field('folder').split('/').map(v => v.trim()).join('/');
    if (folder && folder.split('/').some(part => !part || ['.','..'].includes(part) || part.includes('\\'))) return setError('分类请使用 / 分隔，不能包含空名称或相对路径。');
    const {mode,preset,folder:from} = editor;
    try {
      if (mode.endsWith('分类')) {
        const rename = mode === '编辑分类';
        if (!folder || (folders.has(folder) && (!rename || folder !== from))) return setError('分类名称为空或已存在。');
        if (rename && folder.startsWith(from + '/')) return setError('不能移入自身的子分类。');
        const replace = (path:string) => rename && inside(path,from) ? folder + path.slice(from.length) : path;
        if (rename && folder !== from) props.update(all => Object.fromEntries(Object.entries(all).map(([key,p]) =>
          [key,p.category && inside(p.category,from) ? {...p,category:replace(p.category)} : p])));
        setPrefs(old => ({ ...old, folders:[...new Set([...old.folders.map(replace),folder])],closed:old.closed.map(replace) }));
      } else {
        const key = field('key');
        const next = preset ? cloneDialogueEditorDocument(preset) : createDialogueEditorDocument(key,field('name') || key);
        Object.assign(next,{presetKey:key,name:field('name') || key,category:folder,description:field('description'),
          tags:[...new Set(field('tags').split(/[,，、]/).map(v => v.trim()).filter(Boolean))]});
        if (mode === '编辑预设') props.update(all => ({...all,[key]:next}));
        else props.add(next);
      }
      reset(folder); edit(undefined);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  const actions: [string,()=>void][] = [];
  if (menu) {
    const {folder,preset:p} = menu;
    if (p) {
      actions.push(['打开',()=>props.open(p)],['预览流程',()=>props.preview(p)],['编辑名称、分类和标签',()=>start('编辑预设',folder,p)],
        ['复制预设',()=>start('复制预设',folder,p)],['导出 JSON',()=>props.download(p)],['删除预设',()=>props.remove(p)]);
    } else {
      actions.push(['在此新建预设',()=>start('新建预设',folder)],['新建子分类',()=>start('新建分类',folder ? folder+'/' : '')]);
      if (folder) {
        actions.push(['重命名 / 移动分类',()=>start('编辑分类',folder)]);
        if (!items.some(p => inside(p.category ?? '',folder)) && !dirs.some(d => d.startsWith(folder+'/')))
          actions.push(['删除空分类',()=>setPrefs(old => ({...old,folders:old.folders.filter(f => f !== folder)}))]);
      }
    }
  }
  const filtering = !!(words.length || selectedTag || selected);
  const collapsed = filtering ? resultClosed : prefs.closed;
  const toggle = (dir:string) => {
    const next = collapsed.includes(dir) ? collapsed.filter(f=>f!==dir) : [...collapsed,dir];
    if (filtering) foldResults(next);
    else setPrefs({...prefs,closed:next});
  };
  const currentFolder = selected === '/' ? '' : selected || props.library[props.active]?.category || '';
  return <div className="dialogue-library">
    <div className="panel-card__heading">
      <button aria-expanded={!prefs.hidden} onClick={()=>setPrefs({...prefs,hidden:!prefs.hidden})}>{prefs.hidden?'▸':'▾'} 预设库　{filtering ? total+' / ' : ''}{items.length}</button>
      <button disabled={props.busy} onClick={props.reload}>刷新</button>
    </div>
    {!prefs.hidden && <>
      <div className="dl-tools">
        <button onClick={()=>start('新建预设',currentFolder)}>新建预设</button>
        <button onClick={()=>start('新建分类')}>新建分类</button>
        <button title={prefs.preview?'当前单击预览，切换为单击打开':'当前单击打开，切换为单击预览'} onClick={()=>setPrefs({...prefs,preview:!prefs.preview})}>{prefs.preview?'切换为单击打开':'切换为单击预览'}</button>
      </div>
      <div className="dl-search">
        <input type="search" aria-label="搜索预设" placeholder="搜索名称、ID、标签或描述" value={query} onChange={e=>{foldResults([]);search(e.target.value);}} />
        <select aria-label="筛选分类" value={selected} onChange={e=>{foldResults([]);filter(e.target.value);}}>
          <option value="">全部分类</option>
          {dirs.map(d=><option key={d} value={d || '/'}>{d || '未分类'}</option>)}
        </select>
        <select aria-label="筛选标签" value={selectedTag} onChange={e=>{foldResults([]);setTag(e.target.value);}}>
          <option value="">全部标签</option>
          {tags.map(t=><option key={t}>{t}</option>)}
        </select>
      </div>
      <div className="dl-list" aria-label="对话预设列表">
        {dirs.map(dir=>{
          if (filtering && (!counts.has(dir) || selected && selected !== '/' && !inside(dir,selected))) return null;
          if (collapsed.some(f=>dir.startsWith(f+'/') && (!selected || inside(f,selected)))) return null;
          const closed = collapsed.includes(dir);
          const depth = dir ? dir.split('/').length-1 : 0;
          return <div key={dir} style={{paddingLeft:Math.min(6,depth)*9}} className={hover===dir?'dl-drop':''}
            onDragOver={e=>{e.preventDefault();setHover(dir);}} onDragLeave={()=>setHover(undefined)}
            onDrop={e=>{e.preventDefault();setHover(undefined);move(e.dataTransfer.getData('application/x-dialogue-key'),dir);}}>
            <button className="dl-folder" title={dir || '未分类'} aria-expanded={!closed} onContextMenu={e=>context(e,dir)}
              onClick={()=>toggle(dir)}>
              <span>{closed?'▸':'▾'} {dir.split('/').at(-1) || '未分类'}</span><small>{counts.get(dir) ?? 0}</small>
            </button>
            {!closed && groups.get(dir)?.map(p=><button key={p.presetKey} className="dl-item" data-preset={p.presetKey}
              aria-current={p.presetKey===props.active} draggable onDragStart={e=>e.dataTransfer.setData('application/x-dialogue-key',p.presetKey)}
              title={[p.name,p.presetKey,p.tags?.join(' · '),p.description].filter(Boolean).join('\n')}
              onClick={()=>prefs.preview?props.preview(p):props.open(p)} onContextMenu={e=>context(e,dir,p)}>
              <span>{props.invalid.has(p.presetKey) && <b>⚠ </b>}{props.changed.has(p.presetKey) && <b title="未保存">● </b>}{p.name}</span><small title="流程卡片数">{p.graph.nodes.size}</small>
            </button>)}
          </div>;
        })}
        {!total && <button onClick={()=>reset()}>无匹配预设 · 清除筛选</button>}
      </div>
      <div className="dl-footer">{props.importButton}<button onClick={()=>props.download(props.library[props.active])}>导出当前</button>
        <button title="清除筛选并定位当前预设" onClick={()=>{ reset(props.library[props.active].category); window.requestAnimationFrame(()=>document.querySelector('.dl-item[aria-current=true]')?.scrollIntoView?.({block:'nearest'})); }}>定位当前</button>
      </div>
    </>}
    <div className="preset-filename"><span>当前</span><code title={props.active+'.json'}>{props.active}.json</code></div>
    {menu && createPortal(<div className="dl-menu" role="menu" style={{left:menu.x,top:menu.y}} onPointerDown={e=>e.stopPropagation()} onContextMenu={e=>e.preventDefault()}>
      {actions.map(([label,action])=><button role="menuitem" key={label} onClick={()=>{setMenu(undefined);action();}}>{label}</button>)}
    </div>,document.body)}
    {editor && createPortal(<div className="dl-overlay" onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape')edit(undefined);}} onMouseDown={e=>{if(e.target===e.currentTarget)edit(undefined);}}>
      <form className="dl-dialog" role="dialog" aria-label={editor.mode} onSubmit={e=>{e.preventDefault();submit(e.currentTarget);}}>
        <strong>{editor.mode}</strong>
        {!editor.mode.endsWith('分类') && <>
          <label>预设 ID<input name="key" required autoFocus={editor.mode!=='编辑预设'} readOnly={editor.mode==='编辑预设'} defaultValue={(editor.preset?.presetKey ?? '')+(editor.mode==='复制预设'?'_copy':'')} /></label>
          <label>名称<input name="name" autoFocus={editor.mode==='编辑预设'} defaultValue={(editor.preset?.name ?? '')+(editor.mode==='复制预设'?' 副本':'')} /></label>
        </>}
        <label>分类<input name="folder" list="dialogue-folders" autoFocus={editor.mode.endsWith('分类')} defaultValue={editor.folder} placeholder="例如 主线/第一章，留空为未分类" /></label>
        <datalist id="dialogue-folders">{dirs.map(d=><option key={d} value={d}/>)}</datalist>
        {!editor.mode.endsWith('分类') && <>
          <label>标签<input name="tags" placeholder="多个标签用逗号分隔" defaultValue={editor.preset?.tags?.join('，')} /></label>
          <label>描述<textarea name="description" rows={3} defaultValue={editor.preset?.description} /></label>
        </>}
        {error && <div role="alert">{error}</div>}
        <footer><button type="button" onClick={()=>edit(undefined)}>取消</button><button type="submit">确定</button></footer>
      </form>
    </div>,document.body)}
  </div>;
}
