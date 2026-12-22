import type { UiDocument, UiNode } from './uiDocument.types';
import { resolveUiNodeLayout, type UiRect } from './uiDocument.layout.ts';

export function visualTransform(node: UiNode) {
  const p = node.props;
  const pivot = node.layout.mode === 'absolute' ? { x:.5, y:.5 } : node.layout.pivot;
  const rotation = Number(p.uiRotation) || 0;
  const sx = Math.max(.01, Number(p.uiScaleX) || 1) * (p.uiFlipX ? -1 : 1);
  const sy = Math.max(.01, Number(p.uiScaleY) || 1) * (p.uiFlipY ? -1 : 1);
  const transform = rotation || sx !== 1 || sy !== 1 ? 'rotate(' + rotation + 'deg) scale(' + sx + ',' + sy + ')' : undefined;
  return { pivot, rotation, sx, sy, transform, transformOrigin: pivot.x*100 + '% ' + pivot.y*100 + '%' };
}

// Resolved rectangles already include parent offsets. Compose only the visual transforms.
export function visualMatrix(doc: UiDocument, id: string | null): DOMMatrix {
  if (!id) return new DOMMatrix();
  const node = doc.nodes[id];
  const matrix = visualMatrix(doc, node.parentId);
  const { pivot, rotation, sx, sy, transform } = visualTransform(node);
  if (!transform) return matrix;
  const rect = resolveUiNodeLayout(doc, id)!.layout;
  const x = rect.x + pivot.x * rect.width, y = rect.y + pivot.y * rect.height;
  return matrix.translate(x,y).rotate(rotation).scale(sx,sy).translate(-x,-y);
}

export function selectionStyle(doc: UiDocument, id: string, rect: UiRect) {
  const m = visualMatrix(doc,id);
  const origin = m.transformPoint(rect);
  m.e = origin.x - rect.x;
  m.f = origin.y - rect.y;
  return { transformOrigin:'0 0', transform:m.toString() };
}

export function intersects(doc: UiDocument, id: string, rect: UiRect, left:number, top:number, right:number, bottom:number) {
  const m = visualMatrix(doc,id);
  const points = [rect.x, rect.x + rect.width].flatMap(x => [rect.y,rect.y + rect.height].map(y => m.transformPoint({x,y})));
  return points.some(p => p.x < right) && points.some(p => p.x > left) && points.some(p => p.y < bottom) && points.some(p => p.y > top);
}

export function resizeVisual(node: UiNode, rect: UiRect, width:number, height:number, west:boolean, north:boolean) {
  if (node.props.uiLockAspect) {
    const a = width / rect.width, b = height / rect.height;
    const ratio = Math.max(8 / rect.width, 8 / rect.height, Math.abs(a-1) > Math.abs(b-1) ? a : b);
    width = rect.width * ratio;
    height = rect.height * ratio;
  }
  // Keep the opposite corner fixed, including when the pivot is off-centre.
  const { pivot, rotation, sx, sy } = visualTransform(node);
  const dw = rect.width - width, dh = rect.height - height;
  const offset = new DOMMatrix().rotate(rotation).scale(sx,sy).transformPoint({
    x:dw * (Number(west) - pivot.x), y:dh * (Number(north) - pivot.y),
  });
  return { x:rect.x + pivot.x*dw + offset.x, y:rect.y + pivot.y*dh + offset.y, width, height };
}
