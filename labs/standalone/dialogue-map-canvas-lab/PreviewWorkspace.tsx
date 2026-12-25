import {observeVisualView} from '@/core/dialogue-visuals/viewport';
import type {View} from '@/core/dialogue-visuals/layout';
import {PreviewComparison,type Projection} from './PreviewComparison';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {BackgroundPicker,backgroundStyle,type CanvasBackground} from '@/core/editor-preview/CanvasBackground';
import {dimension,previewSizes,ratio,resizeFrame} from '@/core/editor-preview/resolution';
import {usePreviewCamera} from '@/core/editor-preview/usePreviewCamera';
import type {DialogueEditorDocument} from '@/core/dialogue-map/dialogueMap.types';
import type {Scene,WriteArt} from './previewArtwork';
import {useArtwork,type ArtController} from './useArtwork';

const defaults={
  comparisons:['1920x1080','2560x1080','1280x960','1080x1920'],width:1920,height:1080,lock:false,follow:false,custom:[] as string[],
  outside:'dim',center:false,thirds:false,safe:false,grid:false,ui:false,
  sidebar:280,collapsed:false,large:false,bgZoom:100,bright:100,x:0,y:0,fit:'cover',color:'#303942',solid:false,
  sections:{} as Record<string,boolean>,
};
const key='dialogue-flow-workbench:v1';
const edges={n:'上',s:'下',e:'右',w:'左',nw:'左上',ne:'右上',se:'右下',sw:'左下'};
function load() {
  try {
    const data={...defaults,...JSON.parse(localStorage.getItem(key)??'{}')};
    if (Number.isInteger(data.width)&&data.width>=64&&Number.isInteger(data.height)&&data.height>=64&&Array.isArray(data.custom)) return data as typeof defaults;
  } catch { /* Local storage can be unavailable. */ }
  return defaults;
}

export function PreviewWorkspace({projection,onEditing,doc,scene,controller,write,viewport,controls,footer,onClose,onKey,onNext}:{
  projection:Projection;onEditing():void;doc:DialogueEditorDocument;scene?:Scene;controller:React.RefObject<ArtController|undefined>;write:WriteArt;
  viewport:ReactNode;controls:ReactNode;footer:ReactNode;onClose():void;onKey:(e:React.KeyboardEvent<HTMLElement>)=>void;onNext():void;
}) {
  const [prefs,save]=useState(load);
  const set=(patch:Partial<typeof prefs>)=>save(old=>({...old,...patch}));
  useEffect(()=>{try{localStorage.setItem(key,JSON.stringify(prefs));}catch{/* Optional preferences. */}},[prefs]);
  const [background,changeBackground]=useState<CanvasBackground>({mode:'default'});
  const [warning,warn]=useState('');
  const [full,fullscreen]=useState(false);
  const modal=useRef<HTMLElement>(null);
  const aside=useRef<HTMLElement>(null);
  const backdrop={...(prefs.solid?{background:prefs.color}:backgroundStyle(background)),
              ...(background.mode==='custom'&&!prefs.solid?{backgroundSize:prefs.fit,backgroundPosition:'center',transform:'translate('+prefs.x+'%, '+prefs.y+'%) scale('+prefs.bgZoom/100+')'}:{}),filter:'brightness('+prefs.bright+'%)'};
  const [multi,compare]=useState(false);
  const [editing,setEditing]=useState(false);
  const camera=usePreviewCamera(prefs,prefs.follow,editing && prefs.outside!=='clip' ? .68 : 1);
  const {width,height,view}=camera;
  const resizing=useRef<{edge:string;pointer:number;x:number;y:number;width:number;height:number;view:typeof view;follow:boolean}|undefined>(undefined);
  const [activeEdge,setActiveEdge]=useState('');
  const moveResize=(event:React.PointerEvent)=>{
    const start=resizing.current;
    if(!start || event.pointerId!==start.pointer)return;
    event.stopPropagation();
    const next=resizeFrame(start,start.view,start.edge,event.clientX-start.x,event.clientY-start.y,prefs.lock||event.shiftKey);
    set({width:next.width,height:next.height,follow:false});
    camera.setView(next.view);
  };
  const finishResize=(event:React.PointerEvent,cancel=false)=>{
    const start=resizing.current;
    if(!start || event.pointerId!==start.pointer)return;
    if(!cancel)moveResize(event);
    resizing.current=undefined;
    setActiveEdge('');
    if(cancel){
      set({width:start.width,height:start.height,follow:start.follow});
      camera.setView(start.view);
    }
  };
  const [single,setSingle]=useState<View>();
  const [selected,selectScreen]=useState('');
  const [views,setViews]=useState<Record<string,View>>({});
  const active=multi?(prefs.comparisons.includes(selected)?selected:prefs.comparisons[0]):'';
  const [aw,ah]=active.split('x').map(Number);
  const singleView=single?.width===width&&single.height===height?single:{width,height};
  const currentView=multi?views[active]??{width:aw,height:ah}:singleView;
  useEffect(()=>{
    const el=camera.ref.current?.querySelector<HTMLElement>('.dialogue-flow-viewport');
    if(el && editing&&!multi)return observeVisualView(el,setSingle);
  },[editing,multi,camera.ref]);
  const art=useArtwork(scene,controller,doc,write,currentView,editing);
  const size=width+'x'+height;
  const aspect=ratio({width,height});
  const ratios=['16:9','8:5','21:9','4:3','5:4','1:1','9:16'];
  const options=[...new Set([...previewSizes,...prefs.custom])];
  const resize=(w:number,h:number)=>{set({width:dimension(w),height:dimension(h),follow:false});camera.fit();};
  const field=(axis:'width'|'height')=><input aria-label={axis==='width'?'预览宽度':'预览高度'} type="number" min="64" max="8192"
    key={axis+size} defaultValue={axis==='width'?width:height} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}
    onBlur={e=>{
      const n=e.target.valueAsNumber;
      if(!Number.isFinite(n)){ e.target.value=String(axis==='width'?width:height);return; }
      if(prefs.lock){
        const scale=Math.max(64/Math.min(width,height),Math.min(8192/Math.max(width,height),n/(axis==='width'?width:height)));
        resize(width*scale,height*scale);
        e.target.value=String(dimension((axis==='width'?width:height)*scale));
      } else {
        e.target.value=String(dimension(n));
        if(axis==='width')resize(n,height);else resize(width,n);
      }
    }}/>;
  useEffect(()=>{
    const update=()=>fullscreen(window.document.fullscreenElement===modal.current);
    window.document.addEventListener('fullscreenchange',update);
    return ()=>window.document.removeEventListener('fullscreenchange',update);
  },[]);
  useEffect(()=>{
    const sidebar=aside.current!;
    const init=()=>{
      sidebar.querySelectorAll('details').forEach(item=>{
        const name=item.querySelector('summary')?.textContent?.split(/[（·]/)[0].trim();
        if(!name || item.dataset.bound)return;
        item.dataset.bound=name;
        if(name in prefs.sections)item.open=prefs.sections[name];
        item.ontoggle=()=>save(old=>({...old,sections:{...old.sections,[name]:item.open}}));
      });
    };
    init();
    const observer = new window.MutationObserver(init);
    observer.observe(sidebar,{childList:true,subtree:true});
    return ()=>observer.disconnect();
  },[prefs.sections]);
  const close=()=>{if(full)void window.document.exitFullscreen();onClose();};
  return <div className="dialogue-flow-backdrop" data-large={prefs.large}>
    <section ref={modal} role="dialog" aria-modal="true" aria-labelledby="dialogue-flow-title" className="dialogue-flow-modal"
      onPointerMoveCapture={e=>{if(resizing.current)moveResize(e);else art.update(e);}}
      onPointerUpCapture={e=>{if(resizing.current)finishResize(e);else art.finish(e);}}
      onPointerCancelCapture={e=>{if(resizing.current)finishResize(e,true);else art.finish(e,true);}}
      onKeyDown={e=>{
        if(e.key==='Escape' && full){e.stopPropagation();void window.document.exitFullscreen();return;}
        const target=e.target as HTMLElement;
        if (!target.closest('input,textarea,select,[contenteditable=true]')) {
          if(e.key===' ' && !target.closest('button,summary')){
            e.stopPropagation();e.preventDefault();
            if(!e.repeat){camera.space.current=true;camera.moved.current=false;}
            return;
          }
          if(e.key.toLowerCase()==='f'&&!e.ctrlKey&&!e.metaKey){camera.fit();e.stopPropagation();return;}
          if(!target.closest('button,summary')&&art.nudge(e.key,e.shiftKey)){e.preventDefault();e.stopPropagation();return;}
          if(art.editing && (e.key==='Enter'||/^[1-9]$/.test(e.key))){e.stopPropagation();return;}
        }
        onKey(e);
      }}
      onKeyUp={e=>{if(e.key===' '&&camera.space.current){camera.space.current=false;if(!camera.moved.current&&!art.editing)onNext();}}}>
      <header className="dialogue-flow-header">
        <h2 id="dialogue-flow-title">{doc.name} · 流程预览</h2>
        <button onClick={()=>set({collapsed:!prefs.collapsed})}>{prefs.collapsed?'显示调试':'收起调试'}</button>
        <button onClick={()=>set({large:!prefs.large})}>{prefs.large?'还原':'最大化'}</button>
        <button onClick={()=>{if(full)void window.document.exitFullscreen();else if(modal.current?.requestFullscreen)void modal.current.requestFullscreen().catch(()=>set({large:true}));else set({large:true});}}>{full?'退出全屏':'全屏'}</button>
      </header>
      <button type="button" className="dp-close" aria-label="关闭预览" title="关闭预览 (Esc)" onClick={close}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 3L13 13M13 3L3 13" stroke="currentColor" strokeWidth="3.5" strokeLinecap="square" />
        </svg>
      </button>
      <div className="dp-tools">
        <button aria-pressed={multi} onClick={()=>{art.reset();compare(!multi);}}>{multi?'返回单屏':'多屏对比'}</button>
        {multi ? <>
          <select aria-label="添加对比分辨率" value="" disabled={prefs.comparisons.length>=6} onChange={e=>set({comparisons:[...prefs.comparisons,e.target.value]})}>
            <option value="" disabled>＋ 尺寸（最多 6 个）</option>
            {[...new Set([size,...options])].filter(s=>!prefs.comparisons.includes(s)).map(s=><option value={s} key={s}>{s}</option>)}
          </select>
          {prefs.comparisons.map(s=><button key={s} title="移除此尺寸" disabled={prefs.comparisons.length===1} onClick={()=>set({comparisons:prefs.comparisons.filter(v=>v!==s)})}>{s.replace('x',' × ')}　×</button>)}
          <button onClick={()=>set({comparisons:defaults.comparisons})}>默认</button>
        </> : <>
        <select aria-label="预览分辨率" value={prefs.follow?'auto':size} onChange={e=>{
          if(e.target.value==='auto'){set({follow:true});camera.fit();return;}
          const [w,h]=e.target.value.split('x').map(Number);resize(w,h);
        }}>
          <option value="auto">跟随窗口</option>
          {!options.includes(size)&&<option value={size}>自定义</option>}
          {options.map(s=><option key={s} value={s}>{s.replace('x',' × ')}</option>)}
        </select>
        {field('width')} × {field('height')}
        <select aria-label="预览宽高比" value={aspect} onChange={e=>{
          const [x,y]=e.target.value.split(':').map(Number);
          const unit=Math.max(Math.ceil(64/Math.min(x,y)),Math.min(Math.floor(8192/Math.max(x,y)),Math.round(height/y)));
          resize(x*unit,y*unit);
        }}>
          {!ratios.includes(aspect)&&<option value={aspect}>{aspect}</option>}
          {ratios.map(r=><option key={r} value={r}>{r==='8:5'?'16:10':r}</option>)}
        </select>
        <button aria-pressed={prefs.lock} title="锁定宽高比" onClick={()=>set({lock:!prefs.lock})}>{prefs.lock?'已锁定':'锁比例'}</button>
        <button title="交换宽高" onClick={()=>resize(height,width)}>横竖</button>
        <button disabled={previewSizes.includes(size)} title="添加或删除自定义尺寸" onClick={()=>set({custom:prefs.custom.includes(size)?prefs.custom.filter(s=>s!==size):[...prefs.custom,size]})}>{prefs.custom.includes(size)?'− 尺寸':'+ 尺寸'}</button>
        <button onClick={camera.fit}>适应 F</button><button onClick={camera.actual}>1:1</button>
        <button onClick={()=>camera.zoom(1/1.2)}>−</button><output>{Math.round(view.scale*100)}%</output><button onClick={()=>camera.zoom(1.2)}>＋</button>
        <select aria-label="画面外显示" value={prefs.outside} onChange={e=>set({outside:e.target.value})}>
          <option value="clip">游戏视图</option><option value="dim">画面外半透明</option><option value="show">画面外完整</option>
        </select>
        </>}
        <button aria-pressed={art.editing} onClick={e=>{e.currentTarget.blur();if(!multi)modal.current?.querySelector<HTMLElement>('.dialogue-flow-viewport')?.focus({preventScroll:true});art.reset();if(!editing)onEditing();setEditing(!editing);set({collapsed:false});if(aside.current)aside.current.scrollTop=0;}}>{art.editing?'退出编辑':'编辑立绘 / CG'}</button>
      </div>
      <div className="dialogue-flow-workspace" style={{gridTemplateColumns:prefs.collapsed?'1fr':'minmax(0,1fr) 5px min('+prefs.sidebar+'px,45%)'}}>
        <div className="dp-stage" inert={multi} style={multi?{visibility:'hidden',gridArea:'1 / 1'}:undefined} ref={camera.ref} {...camera.handlers} onDoubleClick={e=>{if(e.target===e.currentTarget)camera.fit();}}>
          <div className="dp-screen" data-outside={prefs.outside} data-ui={prefs.ui} data-editing={art.editing}
            style={{width,height,transform:'translate(-50%,-50%) translate('+view.x+'px,'+view.y+'px) scale('+view.scale+')','--dp-unit':(1/view.scale)+'px'} as React.CSSProperties}>
            <div style={{position:'absolute',inset:0,overflow:'hidden'}}><div className="dp-background" style={backdrop}/></div>
            {viewport}
            <div className="dp-frame">
              {prefs.grid&&<div className="dp-grid"/>}
              {prefs.center&&<div className="dp-center"/>}
              {prefs.thirds&&<div className="dp-thirds"/>}
              {prefs.safe&&<div className="dp-safe"/>}
            </div>
            {!multi && art.overlay(singleView)}
          </div>
          <div className="dp-resize" style={{width:width*view.scale,height:height*view.scale,
            transform:'translate(-50%,-50%) translate('+view.x+'px,'+view.y+'px)'}}>
            {Object.entries(edges).map(([edge,name])=><div key={edge} data-edge={edge} data-active={activeEdge===edge}
              title={'拖动'+name+'边调整分辨率 · Shift 保持比例'} style={{cursor:edge+'-resize'}}
              onPointerDown={event=>{
                if(event.button!==0 || resizing.current)return;
                event.stopPropagation();event.preventDefault();
                event.currentTarget.setPointerCapture(event.pointerId);
                resizing.current={edge,pointer:event.pointerId,x:event.clientX,y:event.clientY,width,height,view,follow:prefs.follow};
                setActiveEdge(edge);
              }}
              onLostPointerCapture={e=>finishResize(e,true)}/>)}
          </div>
          {activeEdge && <output className="dp-size-readout">{width} × {height}　{aspect}</output>}
        </div>
        {multi && <div tabIndex={-1} className="dp-comparison" style={{gridTemplateColumns:'repeat('+(prefs.comparisons.length>4?3:Math.min(2,prefs.comparisons.length))+', minmax(0,1fr))'}}>
          {prefs.comparisons.map(s=><PreviewComparison key={s} size={s} editing={editing} active={s===active}
            activate={()=>selectScreen(s)} overlay={art.overlay} onView={v=>setViews(prev=>({...prev,[s]:v}))} {...projection} background={backdrop} expand={()=>{
            const [w,h]=s.split('x').map(Number);resize(w,h);compare(false);
          }}/>)}
        </div>}
        <div className="dp-split" hidden={prefs.collapsed} onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))set({sidebar:Math.max(210,Math.min(620,modal.current!.getBoundingClientRect().right-e.clientX))});}}/>
        <aside hidden={prefs.collapsed} ref={aside} className="dialogue-flow-controls" aria-label="预览调试">
          {art.inspector}
          <details><summary>构图辅助线</summary>
            <div className="dp-values">{([['center','中心线'],['thirds','九宫格'],['safe','安全区 5%'],['grid','网格'],['ui','UI 边界']] as const).map(([k,label])=>
              <button key={k} aria-pressed={prefs[k]} onClick={()=>set({[k]:!prefs[k]})}>{label}</button>)}</div>
          </details>
          <details><summary>预览背景</summary>
            <BackgroundPicker value={background} change={bg=>{changeBackground(bg);set({solid:false});warn('');}} warn={warn}/>
            {warning && <small>{warning}</small>}
            <label><input type="checkbox" checked={prefs.solid} onChange={e=>set({solid:e.target.checked})}/>自选纯色
              <input type="color" value={prefs.color} onChange={e=>set({solid:true,color:e.target.value})}/></label>
            <label>亮度 {prefs.bright}%<input type="range" min="0" max="200" value={prefs.bright} onChange={e=>set({bright:+e.target.value})}/></label>
            {background.mode==='custom'&&<>
              <select value={prefs.fit} onChange={e=>set({fit:e.target.value})}><option value="cover">铺满</option><option value="contain">完整</option>
                <option value="100% 100%">拉伸</option><option value="auto">原图</option></select>
              <label>缩放 {prefs.bgZoom}%<input type="range" min="10" max="400" value={prefs.bgZoom} onChange={e=>set({bgZoom:+e.target.value})}/></label>
              {(['x','y'] as const).map(k=><label key={k}>{k.toUpperCase()} 偏移 {prefs[k]}%<input type="range" min="-100" max="100" value={prefs[k]} onChange={e=>set({[k]:+e.target.value})}/></label>)}
            </>}
          </details>
          {controls}
        </aside>
      </div>
      <footer className="dp-foot">{footer}<span>中键 / 空格拖动 · 滚轮缩放 · Enter 继续 · 1–9 选项</span></footer>
      {art.context}
    </section>
  </div>;
}
