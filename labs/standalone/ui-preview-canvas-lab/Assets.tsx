import {useMemo,useRef,useState,type PointerEvent} from 'react';
import {resolveUiNode,setUiNodeWorldRect,type UiDocument,type UiDocumentStore,type UiNode} from '@/core/ui-document';
import type {Crop} from '@/core/ui-document/uiCrop';
import {WindowPanel,useList} from './Library';
import {images,fonts} from './VisualControls';
import {normalizedPath} from './editing';

const imageSet=new Set(images);
const folder=(p:string)=>normalizedPath(p).split('/').slice(0,-1).join('/');
const number=(n:number)=>Math.max(1,Math.floor(n||1));
export function Assets({doc,store,selected,close,add}:{
  doc:UiDocument;store:UiDocumentStore;selected?:UiNode;close():void;add(props:Record<string,unknown>):void;
}){
  const [favorites,star]=useList('uiLab.assetStars');
  const [recent,record]=useList('uiLab.recentAssets');
  const [kind,choose]=useState('图片');
  const [q,query]=useState('');
  const [directory,filter]=useState('');
  const [limit,more]=useState(60);
  const [thumb,resize]=useState(104);
  const [src,pick]=useState(String(selected?.props.src??''));
  const [sliceName,nameSlice]=useState(String(selected?.props.spriteName??''));
  const [size,setSize]=useState({width:0,height:0});
  const [rect,crop]=useState<Crop|undefined>(selected?.props.sourceRect as Crop);
  const [grid,gridMode]=useState('手动框选');
  const [cell,configure]=useState({width:16,height:16,x:0,y:0,gap:0});
  const [zoom,scale]=useState(1);
  const [error,warn]=useState('');
  const image=useRef<HTMLImageElement>(null);
  const start=useRef<{x:number;y:number}|null>(null);
  const list=kind==='图片'?images:kind==='字体'?fonts:kind==='收藏'?favorites:recent;
  const dirs=useMemo(()=>[...new Set(list.map(folder))].sort(),[list]);
  const visible=useMemo(()=>list.filter(p=>(!directory||folder(p)===directory)&&normalizedPath(p).toLowerCase().includes(q.toLowerCase())),[directory,q,list]);
  const font=fonts.includes(src);
  const original=String(font?selected?.props.fontAsset??'':selected?.props.src??'');
  const using=(path:string)=>Object.values(doc.nodes).filter(n=>path&&Object.values(n.props).some(v=>typeof v==='string'&&normalizedPath(v)===normalizedPath(path)));
  const used=using(src);
  const canApply=!!selected&&!resolveUiNode(doc,selected)?.locked&&(font?selected.type==='label':selected.type==='image'||selected.type==='panel');
  const remember=()=>record([src,...recent.filter(p=>p!==src)].slice(0,60));
  const props=font?{fontAsset:src}:{src,sourceRect:rect,spriteName:rect?sliceName.trim():''};
  function apply(native:boolean){
    if(!selected||!canApply)return;
    store.mutate('应用资源',draft=>{
      const n=draft.nodes[selected!.id];
      Object.assign(n.props,props);
      if(n.type==='panel')n.props.backgroundMode='image';
      if(native&&!font){
        const r=resolveUiNode(draft,n)!.layout;
        setUiNodeWorldRect(draft,n,{...r,width:rect?.width??size.width,height:rect?.height??size.height});
      }
    });
    remember();close();
  }
  function replace(){
    if(!original||!src||original===src||!confirm('替换当前预设内所有未锁定节点的相同资源？可撤销。'))return;
    store.mutate('批量替换资源',draft=>{
      for(const n of Object.values(draft.nodes)){
        if(resolveUiNode(draft,n)?.locked)continue;
        for(const [k,v] of Object.entries(n.props))if(typeof v==='string'&&normalizedPath(v)===normalizedPath(original)&&
          (['src','fontAsset'].includes(k)||k.endsWith('Image'))){
          n.props[k]=src;if(k==='src'){delete n.props.sourceRect;delete n.props.spriteName;}
        }
      }
    });
    remember();close();
  }
  const unit=(axis:'width'|'height')=>grid==='按行列'?number((size[axis]-cell[axis==='width'?'x':'y']-cell.gap*(cell[axis]-1))/cell[axis]):cell[axis];
  function position(e:PointerEvent){
    const b=image.current!.getBoundingClientRect();
    return {x:Math.round(Math.max(0,Math.min(1,(e.clientX-b.left)/b.width))*size.width),
      y:Math.round(Math.max(0,Math.min(1,(e.clientY-b.top)/b.height))*size.height)};
  }
  function begin(e:PointerEvent<HTMLDivElement>){
    if(!size.width)return;
    const p=position(e);e.preventDefault();
    if(grid==='手动框选'){start.current=p;e.currentTarget.setPointerCapture(e.pointerId);return;}
    const width=unit('width'),height=unit('height');
    const x=cell.x+Math.floor((p.x-cell.x)/(width+cell.gap))*(width+cell.gap);
    const y=cell.y+Math.floor((p.y-cell.y)/(height+cell.gap))*(height+cell.gap);
    if(x>=cell.x&&y>=cell.y&&x+width<=size.width&&y+height<=size.height)crop({x,y,width,height});
  }
  function drag(e:PointerEvent){
    if(!start.current)return;
    const a=start.current,b=position(e);
    if(a.x!==b.x&&a.y!==b.y)crop({x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(a.x-b.x),height:Math.abs(a.y-b.y)});
  }
  function trim(){
    if(!imageSet.has(src)&&!imageSet.has('/'+normalizedPath(src)))return warn('透明边裁剪仅支持本地图片');
    const canvas=document.createElement('canvas');
    const r=rect??{...size,x:0,y:0};
    if(r.width*r.height>16777216)return warn('选区过大，请先框选。');
    canvas.width=r.width;canvas.height=r.height;
    const ctx=canvas.getContext('2d')!;
    ctx.drawImage(image.current!,-r.x,-r.y);
    const data=ctx.getImageData(0,0,r.width,r.height).data;
    let left=r.width,right=-1,top=r.height,bottom=-1;
    for(let i=3;i<data.length;i+=4)if(data[i]){
      const x=(i>>2)%r.width,y=Math.floor((i>>2)/r.width);
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
    }
    if(right>=0)crop({x:r.x+left,y:r.y+top,width:right-left+1,height:bottom-top+1});
    else warn('选区完全透明');
  }
  const z=Math.min(430/size.width,340/size.height)*zoom;
  return <WindowPanel title="资源与图集" close={close}>
    <div className="tools-bar">
      {['图片','字体','收藏','最近'].map(k=><button key={k} aria-pressed={k===kind} onClick={()=>{choose(k);filter('');}}>{k}</button>)}
      <input type="search" autoFocus placeholder="文件名或目录" value={q} onChange={e=>query(e.target.value)}/>
      <select value={directory} onChange={e=>filter(e.target.value)}><option value="">全部目录</option>{dirs.map(d=><option key={d}>{d}</option>)}</select>
      <input type="range" aria-label="缩略图大小" min={74} max={190} value={thumb} onChange={e=>resize(+e.target.value)}/>
    </div>
    <div className="tools-body assets"><section className="tools-grid" style={{gridTemplateColumns:'repeat(auto-fill,minmax('+thumb+'px,1fr))'}}>
      {visible.slice(0,limit).map(p=><article key={p} data-current={p===src}>
        <button className="tool-card" draggable={imageSet.has(p)} onDragStart={e=>{
          e.dataTransfer.setData('application/x-ui-image',p);e.dataTransfer.effectAllowed='copy';
        }} title={'拖到画布添加或替换 · '+normalizedPath(p)} onClick={()=>{pick(p);nameSlice('');crop(undefined);warn('');if(p!==src)setSize({width:0,height:0});scale(1);}}>
          {imageSet.has(p)&&<img draggable={false} alt="" loading="lazy" style={{height:thumb*.75}} src={p}/>}
          <span>{normalizedPath(p).split('/').pop()}</span></button>
        <button className="star-btn" onClick={()=>star(favorites.includes(p)?favorites.filter(f=>f!==p):[p,...favorites])}>{favorites.includes(p)?'★':'☆'}</button>
      </article>)}
      {!visible.length&&<span>此分类中没有匹配的资源</span>}
      {visible.length>limit&&<button onClick={()=>more(limit+60)}>加载更多</button>}
    </section>
    <aside>{src?<><strong>{normalizedPath(src)}</strong>
      {!font&&<>
        <div className="tools-bar"><select value={grid} onChange={e=>{gridMode(e.target.value);configure({...cell,width:4,height:4});}}>
          <option>手动框选</option><option>按格尺寸</option><option>按行列</option></select>
          <span>{size.width} × {size.height}</span><input type="range" aria-label="原图缩放" value={zoom} onChange={e=>scale(+e.target.value)} min={.5} max={8} step={.5}/></div>
        {grid!=='手动框选'&&<div className="tools-bar">{Object.entries(cell).map(([k,v],i)=><label key={k}>{[grid==='按行列'?'列数':'宽',grid==='按行列'?'行数':'高','X','Y','间距'][i]}
          <input type="number" value={v} onChange={e=>configure({...cell,[k]:i<2?number(+e.target.value):Math.max(0,Math.floor(+e.target.value))})}/></label>)}</div>}
        <div className="atlas-stage">
          <div style={{position:'relative',width:size.width?size.width*z:1,height:size.height?size.height*z:1,touchAction:'none',cursor:'crosshair'}}
            onPointerDown={begin} onPointerMove={drag} onLostPointerCapture={()=>{start.current=null;}}>
            <img ref={image} key={src} src={src} alt="" draggable={false}
              onLoad={e=>setSize({width:e.currentTarget.naturalWidth,height:e.currentTarget.naturalHeight})}
              onError={()=>warn('无法加载原图')}/>
            {size.width>0&&grid!=='手动框选'&&<div className="atlas-lines" style={{left:cell.x*z,top:cell.y*z,backgroundSize:(unit('width')+cell.gap)*z+'px '+(unit('height')+cell.gap)*z+'px'}}/>}
            {size.width>0&&rect&&<div className="atlas-rect" style={{left:rect.x*z,top:rect.y*z,width:rect.width*z,height:rect.height*z}}/>}
          </div>
        </div>
        {rect&&<label>切片名称<input value={sliceName} onChange={e=>nameSlice(e.target.value)} placeholder="如：回复药图标"/></label>}
        <div className="tools-bar"><span>{rect?'('+rect.x+', '+rect.y+') '+rect.width+' × '+rect.height:'整张图片'}</span>
          <button onClick={()=>crop(undefined)}>重置选区</button>
          <button disabled={!size.width} onClick={trim}>裁去透明边</button></div>
      </>}
      <div className="tools-bar">
        {!font&&<button className="primary" disabled={!size.width} onClick={()=>{add(props);remember();close();}}>添加图片节点</button>}
        <button disabled={!canApply||(!font&&!size.width)} onClick={()=>apply(false)}>应用到选中节点</button>
        {!font&&<button disabled={!canApply||!size.width} onClick={()=>apply(true)}>应用并恢复原始尺寸</button>}
        {original&&src!==original&&<button disabled={!canApply} onClick={replace}>替换当前预设相同资源</button>}
      </div>
      <span>当前预设引用 · {used.length}　{used.map(n=>n.name).join('、')}</span>
      {error&&<p role="alert">{error}</p>}
    </>:<p>选择图片后可手动框选或点取网格。选中图片节点后打开资源库，可直接替换或恢复原始尺寸。</p>}</aside>
    </div></WindowPanel>;
}
