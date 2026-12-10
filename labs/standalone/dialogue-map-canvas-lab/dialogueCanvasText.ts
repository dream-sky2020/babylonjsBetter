import { ellipsizeCanvasText, layoutCanvasText, type CanvasTextLayout } from '../../../core/ui/canvas-text/canvasTextLayout.ts';
import { dialogueNodeTextFont, DIALOGUE_NODE_TEXT_STYLE, type DialogueNodeLayoutDensity } from '../../../core/dialogue-map/dialogueNodeLayout.ts';

/** Integer device-pixel font sizes avoid fractional rasterization of tiny glyphs. */
export const getDialogueCanvasFontSize = (fontSize: number, scale: number, pixelRatio: number): number => (
  Math.max(Math.ceil(DIALOGUE_NODE_TEXT_STYLE.minimumScreenFontSize * pixelRatio), Math.floor(fontSize * scale * pixelRatio)) / pixelRatio
);
export const getDialogueCanvasTextDetail = (scale: number): DialogueNodeLayoutDensity => scale >= .9 ? 'full' : scale >= .65 ? 'content' : 'compact';
export const getDialogueCanvasTextWidthInset = (scale: number, pixelRatio: number): number => (
  2 * Math.max(1 / pixelRatio, DIALOGUE_NODE_TEXT_STYLE.glyphPadding * scale) + 3 / pixelRatio
);

export const fitDialogueCanvasText = (text: string, box: {
  width: number; height: number; scale: number; pixelRatio: number; maxLines: number; preserveWhitespace?: boolean;
}, measure: (text: string) => number): CanvasTextLayout => {
  const fontSize = getDialogueCanvasFontSize(DIALOGUE_NODE_TEXT_STYLE.bodySize, box.scale, box.pixelRatio);
  const availableHeight = box.height - 3 / box.pixelRatio;
  return layoutCanvasText(text, {
    maxWidth: box.width - getDialogueCanvasTextWidthInset(box.scale, box.pixelRatio),
    // Allow a candidate in a tight row, then check its real glyph height when painting.
    maxLines: Math.min(box.maxLines, availableHeight > 0 ? Math.max(1, Math.floor(availableHeight / (fontSize * .75))) : 0),
    wrap: box.maxLines > 1, preserveWhitespace: box.preserveWhitespace, measure,
  });
};

export const drawDialogueCanvasText = (context: CanvasRenderingContext2D, layout: CanvasTextLayout, box: {
  x: number; y: number; width: number; height: number; scale: number; color: string;
  fontSize?: number; weight?: number; center?: boolean; pixelRatio?: number;
}): void => {
  if (box.width <= 0 || box.height <= 0) return;
  context.save();
  try {
    const pixelRatio = box.pixelRatio ?? (Math.abs(context.getTransform().a) || 1);
    const snapUp = (value: number) => Math.ceil(value * pixelRatio) / pixelRatio;
    const snapDown = (value: number) => Math.floor(value * pixelRatio) / pixelRatio;
    // Keep the original region as the hard boundary. Ink is placed safely inside it.
    context.beginPath(); context.rect(box.x, box.y, box.width, box.height); context.clip();
    const fontSize = getDialogueCanvasFontSize(box.fontSize ?? DIALOGUE_NODE_TEXT_STYLE.bodySize, box.scale, pixelRatio);
    context.font = dialogueNodeTextFont(fontSize, box.weight ?? 400);
    context.fillStyle = box.color; context.textAlign = 'left'; context.textBaseline = 'alphabetic';
    const padding = Math.max(1 / pixelRatio, DIALOGUE_NODE_TEXT_STYLE.glyphPadding * box.scale);
    const left = snapUp(box.x + padding), right = snapDown(box.x + box.width - padding);
    const top = snapUp(box.y + 1 / pixelRatio), bottom = snapDown(box.y + box.height - 1 / pixelRatio);
    const width = Math.max(0, right - left - 1 / pixelRatio);
    if (!width || bottom <= top || !layout.lines.length) return;
    const inkWidth = (text: string) => {
      const metrics = context.measureText(text);
      return Math.max(metrics.width, metrics.actualBoundingBoxRight) + Math.max(0, metrics.actualBoundingBoxLeft);
    };
    const pixel = 1 / pixelRatio;
    const getLine = (text: string, start: number) => {
      const metrics = context.measureText(text || '国Ag');
      const baseline = snapUp(start + Math.max(0, metrics.actualBoundingBoxAscent));
      return { text, baseline, bottom: baseline + Math.max(0, metrics.actualBoundingBoxDescent),
        x: snapUp(left + Math.max(0, metrics.actualBoundingBoxLeft)) };
    };

    const visible: ReturnType<typeof getLine>[] = [];
    let cursor = top;
    for (const source of layout.lines) {
      const line = getLine(ellipsizeCanvasText(source, width, inkWidth), cursor);
      if (line.bottom > bottom) break;
      visible.push(line);
      cursor = snapUp(line.bottom + pixel);
    }
    const last = visible.at(-1);
    if (!last) return;
    if (visible.length < layout.lines.length && !last.text.endsWith('…')) {
      const start = visible.length === 1 ? top : snapUp(visible.at(-2)!.bottom + pixel);
      const abbreviated = getLine(ellipsizeCanvasText(last.text, width, inkWidth, true), start);
      if (abbreviated.text && abbreviated.bottom <= bottom) visible[visible.length - 1] = abbreviated;
    }

    const usedHeight = visible.at(-1)!.bottom - top;
    const spareHeight = Math.max(0, bottom - top - usedHeight);
    const gaps = visible.length - 1;
    const preferredHeight = DIALOGUE_NODE_TEXT_STYLE.lineHeight * box.scale * visible.length;
    const extraGap = gaps ? snapDown(Math.min(spareHeight, Math.max(0, preferredHeight - usedHeight)) / gaps) : 0;
    const offset = box.center ? snapDown((spareHeight - extraGap * gaps) / 2) : 0;
    visible.forEach((line, index) => {
      if (line.text) context.fillText(line.text, line.x, line.baseline + offset + extraGap * index);
    });
  } finally { context.restore(); }
};
