import type { UiDocument } from './uiDocument.types.ts';

export type UiDisplayMode = 'fit' | 'viewport';

export const snapUiPixel = (value: number, pixelRatio = 1) => Math.round(value * pixelRatio) / pixelRatio;

export const resolveUiTextureScale = (scale: number, pixelRatio?: number) =>
  pixelRatio === undefined ? scale : Math.max(1, Math.round(scale * pixelRatio)) / pixelRatio;

export function resolveUiPresentation(
  document: UiDocument,
  viewport: { width: number; height: number; left?: number; top?: number },
  { displayMode = 'fit', anchor, devicePixelRatio = 1 }: {
    displayMode?: UiDisplayMode; anchor?: 'top-left'; devicePixelRatio?: number;
  } = {},
) {
  const { width, height, left = 0, top = 0 } = viewport;
  if (displayMode === 'viewport') {
    return {
      document: { ...document, canvas: { ...document.canvas, width, height } },
      left: snapUiPixel(left, devicePixelRatio) - left,
      top: snapUiPixel(top, devicePixelRatio) - top,
      scale: 1,
      pixelRatio: devicePixelRatio,
    };
  }

  const fit = Math.min(width / document.canvas.width, height / document.canvas.height);
  const anchored = anchor === 'top-left';
  const scale = Math.max(.001, anchored ? Math.min(1, fit) : fit);
  return {
    document,
    left: anchored ? 0 : (width - document.canvas.width * scale) / 2,
    top: anchored ? 0 : (height - document.canvas.height * scale) / 2,
    scale,
    pixelRatio: undefined,
  };
}
