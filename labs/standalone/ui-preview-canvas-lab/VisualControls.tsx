import { useMemo, useRef, useState } from 'react';
import assets from 'virtual:app-public-assets';

import {normalizedPath} from './editing';
export const publicPaths=new Set(assets.map(normalizedPath));
type Control = { label: string; value: string; update(value: string): void };
export const images = assets.filter(path => /\.(png|jpe?g|webp|gif|svg|avif|bmp)$/i.test(path));
export const fonts = assets.filter(path => /\.(woff2?|ttf|otf)$/i.test(path));

export function AssetControl({ label, value, update, kind }: Control & { kind:'image'|'font' }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(48);
  const matches = useMemo(() => (kind === 'image' ? images : fonts).filter(path => decodeURIComponent(path).toLowerCase().includes(query.toLowerCase())), [kind,query]);
  return <div className="ui-asset">
    <span>{label}</span>
    <div><input aria-label={label} value={value} placeholder={kind === 'image' ? '/resources/…' : '/fonts/…'} onChange={e => update(e.target.value)} />
      <button type="button" onClick={() => { setOpen(true); dialog.current?.showModal(); }}>选择</button>
      <button type="button" disabled={!value} onClick={() => update('')}>清除</button></div>
    <dialog ref={dialog} className="ui-asset-dialog" onClose={() => setOpen(false)}>
      {open && <>
        <header><strong>{label} · {matches.length}</strong>
          <input autoFocus placeholder="搜索文件名或目录" value={query} onChange={e => { setQuery(e.target.value); setLimit(48); }}/>
          <button onClick={() => dialog.current?.close()}>关闭</button></header>
        {!matches.length && <p>没有匹配项。将资源放入 public 目录后刷新，或直接填写资源路径。</p>}
        <section>{matches.slice(0,limit).map(path => <button key={path} title={path} onClick={() => { update(path); dialog.current?.close(); }}>
          {kind === 'image' && <img loading="lazy" alt="" src={path}/>}<span>{decodeURIComponent(path)}</span>
        </button>)}</section>
        {matches.length > limit && <button onClick={() => setLimit(limit+48)}>显示更多</button>}
      </>}
    </dialog>
  </div>;
}

export function parseColor(value: string) {
  const hex = value.match(/^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i)?.[1];
  if (hex) return '#' + (hex.length <= 4 ? [...hex].map(c => c+c).join('') : hex).padEnd(8,'f');
  if (value === 'transparent') return '#00000000';
  const rgb = value.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
  if (rgb) return '#' + [...rgb.slice(1,4).map(Number), Number(rgb[4] ?? 1)*255].map(n => Math.min(255,Math.round(n)).toString(16).padStart(2,'0')).join('');
}

export function ColorControl({ label, value, update }: Control) {
  const color = parseColor(value) ?? '#000000ff';
  const rgb = color.slice(0,7);
  const [draft,setDraft] = useState<string>();
  return <div className="ui-rgba">
    <span>{label}</span>
    <input type="color" aria-label={label} value={rgb} onChange={e => update(e.target.value + color.slice(7))}/>
    <input aria-label={label+' 色值'} value={draft ?? value} title="支持 #RRGGBBAA 和 rgba()" onChange={e => setDraft(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      onBlur={() => { if (draft && parseColor(draft)) update(draft); setDraft(undefined); }}/>
    <label>Alpha <input aria-label={label+' 透明度'} type="range" min="0" max="255" value={parseInt(color.slice(7),16)}
      onChange={e => update(rgb + Number(e.target.value).toString(16).padStart(2,'0'))}/></label>
  </div>;
}
