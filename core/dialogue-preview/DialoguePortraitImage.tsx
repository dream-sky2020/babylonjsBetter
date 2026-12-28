import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { DialoguePortrait } from '../dialogue-map/dialogueMap.types';
import { dialoguePortraitSourceRect } from '../dialogue-map/dialoguePortrait';
import { drawDialoguePortrait, loadDialoguePortraitImage } from './dialoguePortraitDrawing';

export function useDialoguePortraitImage(src: string | undefined) {
  const [loaded, setLoaded] = useState<{ src: string; image?: HTMLImageElement }>();
  useEffect(() => {
    if (!src) return;
    let active = true;
    void loadDialoguePortraitImage(src).then(image => {
      if (active) setLoaded({ src, image });
    });
    return () => { active = false; };
  }, [src]);
  return src && loaded?.src === src ? loaded : undefined;
}

export function DialoguePortraitImage({ portrait, className, style, showIssues = false }: {
  portrait: DialoguePortrait; className?: string; style?: CSSProperties; showIssues?: boolean;
}) {
  const loaded = useDialoguePortraitImage(portrait.src);
  const image = loaded?.image;
  const source = image && dialoguePortraitSourceRect(portrait.crop, image.naturalWidth, image.naturalHeight);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scale = source ? Math.min(1, 768 / Math.max(source.width, source.height)) : 1;
  const width = source ? Math.max(1, Math.round(source.width * scale)) : 0;
  const height = source ? Math.max(1, Math.round(source.height * scale)) : 0;
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx || !source || !image) return;
    ctx.clearRect(0, 0, width, height);
    drawDialoguePortrait(ctx, image, source, { x: 0, y: 0, width, height });
  }, [height, image, source, width]);

  if (!source) {
    if (!showIssues || !loaded) return null;
    return <p data-ui-part="root" role="status">{image ? '头像取图范围超出原图。' : '无法加载头像图片。'}</p>;
  }
  return <canvas data-ui-part="root" ref={canvas} className={className} role="img" aria-label="对白头像"
    data-dialogue-portrait={portrait.src} data-portrait-crop={[source.x, source.y, source.width, source.height].join(',')}
    width={width} height={height} style={style} />;
}
