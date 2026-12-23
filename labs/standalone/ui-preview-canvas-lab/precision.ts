import {
  getUiSafeAreaRect,
  resolveUiNodeLayout as resolve,
  setUiNodeWorldRect,
  type UiRect as Rect,
} from '../../../core/ui-document/uiDocument.layout.ts';
import { managedByParent } from '../../../core/ui-document/uiAutoLayout.ts';
import type { UiDocument, UiNode } from '../../../core/ui-document/uiDocument.types.ts';
export const axes = ['x', 'y'] as const;
export type Axis = (typeof axes)[number];
export const dimension = (a: Axis) => (a === 'x' ? 'width' : 'height');
export const end = (r: Rect, a: Axis) => r[a] + r[dimension(a)];
export const center = (r: Rect, a: Axis) => r[a] + r[dimension(a)] / 2;
export function bounds(rs: Rect[]): Rect {
  const x = Math.min(...rs.map((r) => r.x)),
    y = Math.min(...rs.map((r) => r.y));
  return {
    x,
    y,
    width: Math.max(...rs.map((r) => end(r, 'x'))) - x,
    height: Math.max(...rs.map((r) => end(r, 'y'))) - y,
  };
}
export function inside(doc: UiDocument, id: string, root: string) {
  for (let key: string | null = id; key; key = doc.nodes[key]?.parentId) if (key === root) return true;
  return false;
}
export const labels = {
  left: '左对齐',
  'center-x': '水平居中',
  right: '右对齐',
  top: '顶对齐',
  'center-y': '垂直居中',
  bottom: '底对齐',
  gapX: '水平等距',
  gapY: '垂直等距',
  centerX: '横向等中心距',
  centerY: '纵向等中心距',
  fixedX: '指定横距',
  fixedY: '指定纵距',
  tightX: '水平紧排',
  tightY: '垂直紧排',
  width: '等宽',
  height: '等高',
  size: '等尺寸',
  grid: '网格排列',
  tidy: '整理选区',
};
export type Operation = keyof typeof labels;
export function arrange(
  doc: UiDocument,
  ids: string[],
  op: Operation,
  target = 'selection',
  gap = 8,
  cols = 3,
  key = ids.at(-1),
) {
  const items = ids
    .filter((id) => !ids.some((other) => other !== id && inside(doc, id, other)))
    .map((id) => resolve(doc, id)!)
    .filter((n) => n && !n.locked && !managedByParent(doc, n));
  if (!items.length) return;
  const range = bounds(items.map((n) => n.layout)),
    ref = resolve(doc, key!)?.layout ?? range;
  const axis: Axis = op.endsWith('Y') || (op === 'tidy' && range.height > range.width) ? 'y' : 'x',
    dim = dimension(axis);
  if (op.startsWith('center') && !op.includes('-'))
    items.sort((a, b) => center(a.layout, axis) - center(b.layout, axis));
  else if (op === 'grid') items.sort((a, b) => a.layout.y - b.layout.y || a.layout.x - b.layout.x);
  else items.sort((a, b) => a.layout[axis] - b.layout[axis]);
  const first = items[0].layout,
    last = items.at(-1)!.layout;
  const spacing = op.startsWith('tight')
    ? 0
    : op.startsWith('fixed')
      ? gap
      : (range[dim] - items.reduce((sum, n) => sum + n.layout[dim], 0)) / Math.max(1, items.length - 1);
  let pos = range[axis];
  const width = target === 'key' ? ref.width : Math.max(...items.map((n) => n.layout.width)),
    height = target === 'key' ? ref.height : Math.max(...items.map((n) => n.layout.height));
  items.forEach((n, i) => {
    const r = { ...n.layout },
      canvas = { x: 0, y: 0, width: doc.canvas.width, height: doc.canvas.height };
    const b =
      target === 'parent'
        ? n.parentId
          ? resolve(doc, n.parentId)!.layout
          : canvas
        : target === 'safe'
          ? getUiSafeAreaRect(doc)
          : target === 'canvas'
            ? canvas
            : target === 'key'
              ? ref
              : range;
    switch (op) {
      case 'left':
        r.x = b.x;
        break;
      case 'right':
        r.x = end(b, 'x') - r.width;
        break;
      case 'top':
        r.y = b.y;
        break;
      case 'bottom':
        r.y = end(b, 'y') - r.height;
        break;
      case 'center-x':
        r.x = center(b, 'x') - r.width / 2;
        break;
      case 'center-y':
        r.y = center(b, 'y') - r.height / 2;
        break;
      case 'size':
        r.width = width;
        r.height = height;
        break;
      case 'width':
        r.width = width;
        break;
      case 'height':
        r.height = height;
        break;
      case 'grid':
        r.x = range.x + (i % cols) * (width + gap);
        r.y = range.y + Math.floor(i / cols) * (height + gap);
        break;
      case 'centerX':
      case 'centerY':
        r[axis] =
          center(first, axis) +
          (i * (center(last, axis) - center(first, axis))) / Math.max(1, items.length - 1) -
          r[dim] / 2;
        break;
      default:
        r[axis] = pos;
        pos += r[dim] + spacing;
        if (op === 'tidy') {
          if (axis === 'x') r.y = range.y;
          else r.x = range.x;
        }
    }
    setUiNodeWorldRect(doc, doc.nodes[n.id], r);
  });
}
export type Guide = { axis: Axis; at: number; from: number; to: number; label?: string };
export function magnet(
  rect: Rect,
  targets: Rect[],
  threshold: number,
  handle = '',
  enabled = ['edge', 'center', 'equal', 'size'],
) {
  const guides: Guide[] = [],
    delta = { x: 0, y: 0 };
  for (const a of axes) {
    const cross = a === 'x' ? 'y' : 'x',
      dim = dimension(a),
      low = handle.includes(a === 'x' ? 'w' : 'n');
    const points = handle ? [low ? rect[a] : end(rect, a)] : [rect[a], center(rect, a), end(rect, a)];
    let best = threshold + 1,
      guide: Guide | undefined;
    function offer(diff: number, at: number, t: Rect, label?: string) {
      if (Math.abs(diff) > threshold || Math.abs(diff) >= best) return;
      best = Math.abs(diff);
      delta[a] = diff;
      guide = {
        axis: a,
        at,
        from: Math.min(t[cross], rect[cross]),
        to: Math.max(end(t, cross), end(rect, cross)),
        label,
      };
    }
    for (const t of targets) {
      for (const v of points) {
        if (enabled.includes('edge')) for (const q of [t[a], end(t, a)]) offer(q - v, q, t);
        if (enabled.includes('center')) offer(center(t, a) - v, center(t, a), t);
      }
      if (handle && enabled.includes('size')) {
        const diff = (t[dim] - rect[dim]) * (low ? -1 : 1);
        offer(diff, points[0] + diff, t, '同尺寸 ' + Math.round(t[dim]));
      }
    }
    if (!handle && enabled.includes('equal')) {
      const row = targets
        .filter((t) => end(t, cross) > rect[cross] && t[cross] < end(rect, cross))
        .sort((u, v) => u[a] - v[a]);
      for (let i = 1; i < row.length; i++) {
        const left = row[i - 1],
          right = row[i],
          gap = right[a] - end(left, a);
        if (gap < 0) continue;
        for (const [at, d] of [
          [end(right, a) + gap, gap],
          [left[a] - gap - rect[dim], gap],
          [end(left, a) + (gap - rect[dim]) / 2, (gap - rect[dim]) / 2],
        ]) {
          if (d >= 0) offer(at - rect[a], at, bounds([left, right]), '间距 ' + Math.round(d));
        }
      }
    }
    if (guide) guides.push(guide);
  }
  return { guides, delta };
}
export function reorder(doc: UiDocument, n: UiNode, target: string, after: boolean) {
  if (!n.parentId || n.id === target || doc.nodes[target]?.parentId !== n.parentId) return;
  const p = doc.nodes[n.parentId],
    ids = p.childIds.filter((id) => id !== n.id);
  ids.splice(ids.indexOf(target) + Number(after !== !!p.props.reverse), 0, n.id);
  p.childIds = ids;
}
