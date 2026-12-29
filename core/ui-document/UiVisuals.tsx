import { useCrop } from './uiCrop';
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { UiReactComponentProps } from './uiDocument.types';
import { imageDefaults, labelDefaults, panelDefaults } from '../ui/prefabs/visualFields';

type Props = Record<string, unknown>;
const pixels = (p: Props, keys: string[]) => keys.map(k => Number(p[k]) + 'px').join(' ');
const edges = (p: Props, key: string) => pixels(p, ['Top','Right','Bottom','Left'].map(side => key + side));
const shadow = (p: Props) => pixels(p, ['shadowX','shadowY','blur']);
export const panelRadius = (p: Props) => p.separateCorners ? pixels(p, ['topLeft','topRight','bottomRight','bottomLeft']) : Number(p.cornerRadius ?? 8);

export function UiImage({ node, runtime }: UiReactComponentProps) {
  const part = node.type === 'panel' ? 'background-image' : 'root';
  const p: Props = { ...imageDefaults, ...node.props };
  const read = (key: string) => runtime.resolveBinding(node.bindings?.[key]?.source ?? '', node.bindings?.[key]?.fallback ?? p[key]);
  const src = useCrop(String(read('src')),p.sourceRect);
  const [failed, setFailed] = useState('');
  const style: CSSProperties = { width:'100%', height:'100%', display:'block', boxSizing:'border-box', imageRendering:p.pixelated ? 'pixelated' : 'auto' };
  if (!src || failed === src) return runtime.mode === 'edit' ? <div data-ui-part={part} style={{ ...style, border:'1px dashed #8996ac', color:'#afbcd0', display:'grid', placeItems:'center', overflow:'hidden' }}>{src ? '图片加载失败' : '选择图片'}</div> : null;
  const url = 'url(' + JSON.stringify(src) + ')';
  if (p.imageMode === 'sliced') {
    const sides = ['Top','Right','Bottom','Left'].map(side => Math.max(0, Number(p['slice' + side])));
    return <div data-ui-part={part} style={{ ...style, borderStyle:'solid', borderColor:'transparent', borderImageSource:url,
      borderImageSlice:sides.join(' ') + (p.centerFill ? ' fill' : ''), borderWidth:sides.map(v => v * Number(p.sliceScale) + 'px').join(' ') }} />;
  }
  if (p.imageMode === 'tiled') return <div data-ui-part={part} style={{ ...style, backgroundImage:url, backgroundSize:p.tileSize ? p.tileSize + 'px auto' : 'auto' }} />;
  if (p.imageMode === 'filled') {
    const percent = Math.max(0, Math.min(1, Number(read('amount')) || 0)) * 100;
    if (p.direction === 'radial') style.maskImage = 'conic-gradient(black ' + percent + '%, transparent 0)';
    else style.clipPath = 'inset(' + ['up','right','down','left'].map(dir => dir === p.direction ? (100-percent) + '%' : '0').join(' ') + ')';
  }
  return <img data-ui-part={part} draggable={false} alt="" src={src} onError={() => setFailed(src)}
    style={{ ...style, objectFit:p.imageMode === 'contain' || p.imageMode === 'cover' ? p.imageMode : 'fill' }} />;
}

export function UiPanel({ fill, ...props }: UiReactComponentProps & { fill: string }) {
  const p: Props = { ...panelDefaults, ...props.node.props };
  return <div data-ui-part="root" style={{ width:'100%',height:'100%',boxSizing:'border-box', overflow:'hidden', backgroundColor:fill,
    backgroundImage:p.backgroundMode === 'gradient' ? 'linear-gradient(' + p.angle + 'deg,' + fill + ',' + p.gradientEnd + ')' : undefined,
    borderColor:String(p.stroke), borderStyle:String(p.borderStyle), borderRadius:panelRadius(p),
    borderWidth:p.separateEdges ? edges(p,'edge') : Number(p.strokeWidth),
    boxShadow:p.shadow ? (p.inset ? 'inset ' : '') + shadow(p) + ' ' + p.spread + 'px ' + p.shadowColor : undefined }}>
    {p.backgroundMode === 'image' && <UiImage {...props} />}
  </div>;
}

export function UiLabel({ props, text }: { props: Props; text: string }) {
  const p: Props = { ...labelDefaults, ...props };
  const asset = String(p.fontAsset);
  const family = 'ui-' + encodeURIComponent(asset);
  const span = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!asset) return;
    const face = new FontFace(family, 'url(' + JSON.stringify(asset) + ')');
    document.fonts.add(face);
    face.load().catch(() => console.warn('字体加载失败', asset));
    return () => { document.fonts.delete(face); };
  }, [asset, family]);
  useLayoutEffect(() => {
    const el = span.current;
    if (!el) return;
    const max = Math.max(1, Math.min(4096, Math.floor(Number(p.fontSize))));
    el.style.fontSize = max + 'px';
    if (!p.autoSize) return;
    const fit = () => {
      let high = max, low = Math.min(high, Math.max(1, Math.floor(Number(p.minFontSize))));
      while (high - low >= 1) {
        const mid = Math.ceil((low + high) / 2);
        el.style.fontSize = mid + 'px';
        if (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth) high = mid - 1;
        else low = mid;
      }
      el.style.fontSize = low + 'px';
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el.parentElement!);
    document.fonts.addEventListener('loadingdone', fit);
    return () => { observer.disconnect(); document.fonts.removeEventListener('loadingdone', fit); };
  });
  const lines = Number(p.maxLines) || (p.overflow === 'ellipsis' ? 1 : 0);
  const overflow = p.overflow === 'visible' && !lines ? 'visible' : 'hidden';
  return <div data-ui-part="root" style={{ display:'flex', width:'100%', height:'100%', alignItems:String(p.vertical), boxSizing:'border-box', padding:edges(p,'pad'), overflow }}>
    <span data-ui-part="text" ref={span} style={{ width:'100%', maxHeight:'100%', overflow, minWidth:0,
      fontFamily:(asset ? '"' + family + '", ' : '') + p.fontFamily + ', sans-serif', color:String(p.textColor),
      fontSize:Number(p.fontSize), fontStyle:p.italic ? 'italic':'normal', fontWeight:Number(p.weight),
      textDecoration:[p.underline && 'underline', p.strike && 'line-through'].filter(Boolean).join(' ') || 'none',
      textAlign:p.align as CSSProperties['textAlign'], whiteSpace:p.wrap ? (p.preserveLines ? 'pre-wrap':'normal') : (p.preserveLines ? 'pre':'nowrap'),
      overflowWrap:'anywhere', letterSpacing:Number(p.letterSpacing), lineHeight:p.lineHeight ? p.lineHeight + 'px':'normal',
      textShadow:p.shadow ? shadow(p) + ' ' + p.shadowColor : undefined, WebkitTextStroke:p.outlineWidth + 'px ' + p.outlineColor,
      textOverflow:p.overflow === 'ellipsis' ? 'ellipsis':'clip', display:lines && p.wrap ? '-webkit-box':'block',
      WebkitLineClamp:lines || undefined, WebkitBoxOrient:'vertical' }}>{text}</span>
  </div>;
}
