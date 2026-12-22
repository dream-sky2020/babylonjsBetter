import { useRef, useState, type PointerEvent } from 'react';
import {useCrop} from '@/core/ui-document/uiCrop';
import { createPortal } from 'react-dom';
import './sliceEditor.css';

const sides = ['Left','Right','Top','Bottom'] as const;
type Side = typeof sides[number];
const opposite = {Left:'Right',Right:'Left',Top:'Bottom',Bottom:'Top'} as const;
const names = {Left:'左',Right:'右',Top:'上',Bottom:'下'};
type Cuts = Record<Side,number>;
const horizontal = (side:Side) => side === 'Left' || side === 'Right';

export function SliceEditor({ src, values, apply }: {
  src:string; values:Record<string,unknown>; apply(props:Record<string,number>):void;
}) {
  src=useCrop(src,values.sourceRect);
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [cuts,setCuts] = useState<Cuts>({Left:0,Right:0,Top:0,Bottom:0});
  const [size,setSize] = useState({w:0,h:0});
  const [zoom,setZoom] = useState(1);
  const [open,setOpen] = useState(false);
  const [error,setError] = useState(false);
  const length = (side:Side) => horizontal(side) ? size.w : size.h;
  const change = (side:Side, n:number) => setCuts(old => ({...old,[side]:Math.max(0,Math.min(Math.round(n),length(side)-old[opposite[side]]-1))}));
  function drag(e:PointerEvent, side:Side) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId) || !frame.current) return;
    const r = frame.current.getBoundingClientRect();
    const ratio = horizontal(side) ? (e.clientX-r.left)/r.width : (e.clientY-r.top)/r.height;
    change(side,length(side)*(side === 'Right' || side === 'Bottom' ? 1-ratio : ratio));
  }
  const scale = Math.min(560/size.w,390/size.h)*zoom;
  const border = [cuts.Top,cuts.Right,cuts.Bottom,cuts.Left];
  return <div className="ui-slice-entry">
    <button type="button" disabled={!src} onClick={() => {
      setOpen(true); setError(false); setZoom(1); setSize({w:0,h:0}); dialog.current?.showModal();
    }}>{src ? '编辑九宫格切线…' : '请先选择图片'}</button>
    {createPortal(<dialog className="ui-slice-dialog" ref={dialog} onClose={() => setOpen(false)}>
      {open && <>
        <header><strong>九宫格切片</strong><span>{size.w} × {size.h} px</span>
          <label>缩放 <input type="range" min=".5" max="4" step=".25" value={zoom} onChange={e=>setZoom(+e.target.value)}/></label>
          <button onClick={()=>setZoom(1)}>适应</button>
        </header>
        <main>
          <div className="slice-stage">
            {error && <span>无法加载原图，请检查资源路径。</span>}
            <div className="slice-source" ref={frame} style={{width:size.w ? size.w*scale : 0,height:size.h ? size.h*scale : 0}}>
              <img alt="" draggable={false} src={src} onError={()=>setError(true)} onLoad={e=>{
                const {naturalWidth:w,naturalHeight:h}=e.currentTarget;
                setSize({w,h});
                const next = {} as Cuts;
                for (const side of sides) {
                  const max = (horizontal(side) ? w : h) - 1;
                  next[side]=Math.max(0,Math.min(Math.round(Number(values['slice'+side])||0),max-(next[opposite[side]]||0)));
                }
                setCuts(next);
              }}/>
              {size.w>0 && sides.map(side => <button key={side} type="button"
                className={'slice-line '+side} aria-label={names[side]+'切线'} title={names[side]+' '+cuts[side]+' px'}
                style={{[side.toLowerCase()]:cuts[side]/length(side)*100+'%'}}
                onPointerDown={e=>{e.currentTarget.focus();e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault();}}
                onPointerMove={e=>drag(e,side)}
                onKeyDown={e=>{
                  const step = horizontal(side) ? (e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0) : (e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:0);
                  if(step){e.preventDefault();change(side,cuts[side]+step*(side==='Right'||side==='Bottom'?-1:1));}
                }}/>)}
            </div>
          </div>
          <aside><strong>边距 · 原图像素</strong>
            {sides.map(side=><label key={side}>{names[side]}<input type="number" min={0} max={length(side)-cuts[opposite[side]]-1} value={cuts[side]} onChange={e=>change(side,+e.target.value)}/></label>)}
            <button disabled={!size.w} onClick={()=>setCuts({Left:Math.floor(size.w/3),Right:Math.floor(size.w/3),Top:Math.floor(size.h/3),Bottom:Math.floor(size.h/3)})}>等分九宫格</button>
            <strong>拉伸预览</strong>
            <div className="slice-result" style={{borderImageSource:'url('+JSON.stringify(src)+')',borderImageSlice:border.join(' ')+(values.centerFill?' fill':''),borderWidth:border.map(n=>n*Number(values.sliceScale??1)+'px').join(' ')}}/>
          </aside>
        </main>
        <footer><span>拖动切线或用方向键微调</span><button onClick={()=>dialog.current?.close()}>取消</button>
          <button disabled={!size.w || error} onClick={()=>{
            apply(Object.fromEntries(sides.map(side=>['slice'+side,cuts[side]])));
            dialog.current?.close();
          }}>应用切片</button></footer>
      </>}
    </dialog>,document.body)}
  </div>;
}
