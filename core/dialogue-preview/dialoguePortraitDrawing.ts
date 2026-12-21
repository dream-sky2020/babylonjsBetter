import type { DialoguePortraitCrop } from '../dialogue-map/dialogueMap.types';
import { resolveAppAssetUrl } from '../resources/appAssetUrl';

const portraitImages = new Map<string, Promise<HTMLImageElement | undefined>>();

export function loadDialoguePortraitImage(src: string): Promise<HTMLImageElement | undefined> {
  const url = resolveAppAssetUrl(src);
  const cached = portraitImages.get(url);
  if (cached) return cached;
  const loading = new Promise<HTMLImageElement | undefined>(resolve => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(undefined);
    image.src = url;
  });
  portraitImages.set(url, loading);
  void loading.then(image => {
    if (!image) portraitImages.delete(url);
  });
  return loading;
}

export function drawDialoguePortrait(
  ctx: CanvasRenderingContext2D, image: HTMLImageElement, source: DialoguePortraitCrop, target: DialoguePortraitCrop,
): void {
  const scale = Math.min(target.width / source.width, target.height / source.height);
  const width = source.width * scale, height = source.height * scale;
  ctx.drawImage(image, source.x, source.y, source.width, source.height,
    target.x + (target.width - width) / 2, target.y + (target.height - height) / 2, width, height);
}
