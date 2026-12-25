import {resolveArt,type ImageSize,type View} from '@/core/dialogue-visuals/layout';
import {observeVisualView} from '@/core/dialogue-visuals/viewport';
import { dialoguePortraitSourceRect } from '@/core/dialogue-map/dialoguePortrait';
import type { DialogueCharacterArt, DialogueIllustration } from '@/core/dialogue-map/dialogueMap.types';
import type { DialogueVisualFrame } from '@/core/dialogue-map/dialogueVisuals';
import { drawDialoguePortrait, loadDialoguePortraitImage } from '@/core/dialogue-preview/dialoguePortraitDrawing';
import type { LabViewportManager } from '@/labs/kit/labViewportManager';

export type DialogueVisualLayer = {
  update(frame: DialogueVisualFrame, location?: {nodeId:string; lineIndex:number}): void;
  show(): void;
  hide(): void;
  dispose(): void;
};

type Slot = { root: HTMLElement; key: string; media?: HTMLElement; image?: ImageSize };

export function createDialogueVisualLayer(viewport: Pick<LabViewportManager, 'openHtmlLayer'>): DialogueVisualLayer {
  const layer = viewport.openHtmlLayer({
    id: 'dialogue-visuals', title: '对白演出', mode: 'overlay', inputMode: 'passthrough', chrome: false, initiallyVisible: true,
  });
  layer.root.style.zIndex = '-1';
  layer.content.setAttribute('aria-hidden', 'true');
  Object.assign(layer.content.style, { position: 'relative', containerType: 'size' });
  const illustration: Slot = { root: document.createElement('div'), key: '' };
  illustration.root.dataset.dialogueIllustration = '';
  Object.assign(illustration.root.style, { position: 'absolute', inset: '0' });
  const cast = document.createElement('div');
  Object.assign(cast.style, { position: 'absolute', inset: '0', isolation: 'isolate' });
  layer.content.append(illustration.root, cast);
  const slots = new Map<string, Slot>();
  let current:DialogueVisualFrame|undefined;
  let view:View|undefined;
  function position(id:string,slot:Slot,ms=0){
    const art=current?.characters[id];
    if(!view || !art)return;
    const image=art.crop??slot.image;
    if(!image)return;
    const {left,top,width,height}=resolveArt(art,view,image,current?.stage,current?.characters,id);
    Object.assign(slot.root.style,{
      left:left+'px',top:top+'px',width:width+'px',height:height+'px',
      transition:['left','top','height','width'].map(key=>key+' '+ms+'ms ease-in-out').join(', '),
    });
  }
  const disconnect=observeVisualView(layer.root.parentElement??layer.content,next=>{
    view=next;
    for(const [id,slot] of slots)position(id,slot);
  });
  let revision = 0;
  let disposed = false;
  const duration = (frame: DialogueVisualFrame, kind: 'fade' | 'move') =>
    frame.transition?.kind === kind && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ? frame.transition.durationMs : 0;

  function fade(element: HTMLElement, from: number, to: number, ms: number, remove = false) {
    if (ms && typeof element.animate === 'function') {
      const animation = element.animate([{ opacity: from }, { opacity: to }], { duration: ms, fill: 'both' });
      void animation.finished.then(() => { if (remove) element.remove(); else animation.cancel(); }, () => {});
    } else if (remove) element.remove();
  }

  function updateImage(slot: Slot, image: DialogueCharacterArt | DialogueIllustration | null, ms: number) {
    const key = image ? JSON.stringify([image.src, 'fit' in image ? image.fit : undefined, 'crop' in image ? image.crop : undefined]) : '';
    if (slot.key === key) return;
    slot.key = key;
    if (!image) {
      if (slot.media) fade(slot.media, 1, 0, ms, true);
      slot.media = undefined;
      delete slot.root.dataset.src;
      return;
    }
    void loadDialoguePortraitImage(image.src).then(loaded => {
      if (disposed || slot.key !== key) return;
      if (!loaded) {
        if (slot.media) fade(slot.media, 1, 0, ms, true);
        slot.media = undefined;
        delete slot.root.dataset.src;
        return;
      }
      let media: HTMLElement;
      if ('zIndex' in image && image.crop) {
        const crop = dialoguePortraitSourceRect(image.crop, loaded.naturalWidth, loaded.naturalHeight);
        if (!crop) {
          if (slot.media) fade(slot.media, 1, 0, ms, true);
          slot.media = undefined;
          delete slot.root.dataset.src;
          return;
        }
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 1200 / Math.max(crop.width, crop.height));
        canvas.width = Math.max(1, Math.round(crop.width * scale));
        canvas.height = Math.max(1, Math.round(crop.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        drawDialoguePortrait(ctx, loaded, crop, { x: 0, y: 0, width: canvas.width, height: canvas.height });
        media = canvas;
      } else media = loaded.cloneNode(false) as HTMLImageElement;
      if ('zIndex' in image) {
        slot.image={width:loaded.naturalWidth,height:loaded.naturalHeight};
        position(slot.root.dataset.dialogueCharacter!,slot);
        Object.assign(media.style, { position: 'absolute', inset:'0',height:'100%',width:'100%',maxWidth:'none' });
      } else {
        Object.assign(media.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: image.fit ?? 'cover' });
      }
      if (slot.media) fade(slot.media, 1, 0, ms, true);
      slot.media = media;
      slot.root.dataset.src = image.src;
      slot.root.append(media);
      fade(media, 0, 1, ms);
    });
  }

  return {
    update(frame) {
      if (disposed || frame.revision === revision) return;
      current=frame;
      revision = frame.revision;
      const fadeMs = duration(frame, 'fade'), moveMs = duration(frame, 'move');
      const cg = frame.illustration;
      Object.assign(illustration.root.style, {
        transform: 'translate(' + ((cg?.position?.x ?? .5)-.5)*100 + '%, ' + ((cg?.position?.y ?? .5)-.5)*100 + '%) scale(' + (cg?.scale ?? 1) + ')',
        opacity: String(cg?.opacity ?? 1), transition: 'transform ' + moveMs + 'ms ease-in-out',
      });
      updateImage(illustration, cg, fadeMs);
      for (const [id, slot] of slots) {
        if (Object.hasOwn(frame.characters, id)) continue;
        slot.key = '';
        slots.delete(id);
        fade(slot.root, 1, 0, fadeMs, true);
      }
      for (const [id, art] of Object.entries(frame.characters)) {
        let slot = slots.get(id);
        if (!slot) {
          slot = { root: document.createElement('div'), key: '' };
          slot.root.dataset.dialogueCharacter = id;
          Object.assign(slot.root.style, { position:'absolute' });
          slots.set(id, slot);
          cast.append(slot.root);
        }
        Object.assign(slot.root.style,{opacity:String(art.opacity??1),zIndex:String(art.zIndex)});
        position(id,slot,moveMs);
        updateImage(slot, art, fadeMs);
      }
    },
    show: layer.show,
    hide: layer.hide,
    dispose() { disposed = true; disconnect(); layer.dispose(); },
  };
}
