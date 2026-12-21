import { useId, useRef, useState, type PointerEvent } from 'react';
import type { DialoguePortrait, DialoguePortraitCrop } from '../../../core/dialogue-map/dialogueMap.types';
import { dialoguePortraitSourceRect } from '../../../core/dialogue-map/dialoguePortrait';
import { DialoguePortraitImage, useDialoguePortraitImage } from '../../../core/dialogue-preview/DialoguePortraitImage';

type Props = { portrait?: DialoguePortrait; onChange(portrait: DialoguePortrait | undefined): void };
type Point = { x: number; y: number };
const cropFields = [['x', 'X'], ['y', 'Y'], ['width', '宽'], ['height', '高']] as const;

export function DialoguePortraitEditor(props: Props) {
  const [expanded, setExpanded] = useState(false);
  return <details className="dialogue-portrait-editor" onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>{props.portrait ? '头像 · 已配置' : '头像'}</summary>
    {expanded ? <PortraitControls {...props} /> : null}
  </details>;
}

function PortraitControls({ portrait, onChange }: Props) {
  const listId = useId();
  const [assets, setAssets] = useState<string[]>();
  const loaded = useDialoguePortraitImage(portrait?.src);
  const image = loaded?.image;
  const [draft, setDraft] = useState<DialoguePortraitCrop>();
  const drag = useRef<{ pointerId: number; start: Point }>(null);
  const bounds = image && { x: 0, y: 0, width: image.naturalWidth, height: image.naturalHeight };
  const crop = portrait?.crop;
  const withoutCrop = (src: string): DialoguePortrait => portrait?.side ? { src, side: portrait.side } : { src };
  const activeCrop = draft ?? crop;
  const outOfBounds = !!(crop && bounds && !dialoguePortraitSourceRect(crop, bounds.width, bounds.height));

  const imagePoint = (event: PointerEvent<HTMLDivElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect();
    const toPixel = (value: number, length: number) => Math.round(Math.min(1, Math.max(0, value)) * length);
    return { x: toPixel((event.clientX - rect.left) / rect.width, bounds!.width),
      y: toPixel((event.clientY - rect.top) / rect.height, bounds!.height) };
  };
  const dragRect = (first: Point, last: Point): DialoguePortraitCrop => ({
    x: Math.min(first.x, last.x), y: Math.min(first.y, last.y),
    width: Math.abs(first.x - last.x), height: Math.abs(first.y - last.y),
  });

  return <>
    <label className="field"><span>图片路径</span>
      <input key={portrait?.src ?? ''} list={listId} defaultValue={portrait?.src ?? ''} placeholder="resources/头像.png"
        onFocus={() => {
          if (assets) return;
          void import('../../../core/resources/publicAssetManifest').then(({ readBundledPublicAssetPaths }) => {
            setAssets(readBundledPublicAssetPaths(/\.(?:png|jpe?g|webp|gif|avif|svg)$/i));
          }).catch(() => setAssets([]));
        }}
        onBlur={event => {
          const src = event.currentTarget.value.trim().replace(/^\/+/, '');
          if (src !== (portrait?.src ?? '')) {
            setDraft(undefined);
            onChange(src ? withoutCrop(src) : undefined);
          }
        }}
        onKeyDown={event => {
          if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); }
        }} />
    </label>
    <datalist id={listId}>{assets?.map(path => <option key={path} value={path.replace(/^\/+/, '')} />)}</datalist>
    {portrait ? <label className="field"><span>头像位置</span>
      <select value={portrait.side ?? 'left'} onChange={event => {
        const side = event.currentTarget.value === 'right' ? 'right' : 'left';
        onChange({ ...portrait, side });
      }}>
        <option value="left">左侧</option>
        <option value="right">右侧</option>
      </select>
    </label> : null}
    {portrait ? <div className="dialogue-portrait-actions">
      <button type="button" disabled={!bounds} onClick={() => onChange({ ...portrait, crop: bounds })}>启用取图范围</button>
      <button type="button" disabled={!crop} onClick={() => onChange(withoutCrop(portrait.src))}>使用整图</button>
      <button type="button" onClick={() => onChange(undefined)}>移除头像</button>
    </div> : null}
    {image && bounds && portrait ? <>
      <div className="dialogue-portrait-crop-source"
        onPointerDown={event => {
          if (event.button !== 0 || drag.current) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { pointerId: event.pointerId, start: imagePoint(event) };
          setDraft(undefined);
        }}
        onPointerMove={event => {
          if (drag.current?.pointerId === event.pointerId) setDraft(dragRect(drag.current.start, imagePoint(event)));
        }}
        onPointerUp={event => {
          if (drag.current?.pointerId !== event.pointerId) return;
          const next = dragRect(drag.current.start, imagePoint(event));
          drag.current = null;
          setDraft(undefined);
          if (next.width && next.height) onChange({ ...portrait, crop: next });
        }}
        onLostPointerCapture={() => { drag.current = null; setDraft(undefined); }}>
        <img src={image.src} draggable={false} alt="头像原图，可拖动框选取图范围" />
        {activeCrop ? <div className="dialogue-portrait-crop-rect" style={{
          left: activeCrop.x / bounds.width * 100 + '%', top: activeCrop.y / bounds.height * 100 + '%',
          width: activeCrop.width / bounds.width * 100 + '%', height: activeCrop.height / bounds.height * 100 + '%',
        }} /> : null}
      </div>
      <small>在原图上拖动框选。坐标从左上角开始，单位为原图像素。</small>
    </> : null}
    {crop && portrait ? <div className="dialogue-portrait-crop-fields">{cropFields.map(([field, name]) =>
      <label className="field" key={field}><span>{name}</span>
        <input aria-label={'头像取图范围 ' + name} type="number" min={field === 'x' || field === 'y' ? 0 : 1}
          value={crop[field]} onChange={event => {
            const value = event.currentTarget.valueAsNumber;
            if (Number.isSafeInteger(value) && value >= Number(event.currentTarget.min)) {
              onChange({ ...portrait, crop: { ...crop, [field]: value } });
            }
          }} />
      </label>)}</div> : null}
    {outOfBounds ? <small role="status">取图范围超出原图，请调整。</small> : null}
    {portrait && !outOfBounds ? <DialoguePortraitImage portrait={portrait} showIssues
      style={{ display: 'block', width: 80, height: 80, objectFit: 'contain' }} /> : null}
  </>;
}
