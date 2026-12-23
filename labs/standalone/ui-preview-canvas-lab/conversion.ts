import { resolveUiNodeLayout as resolve, setUiNodeWorldRect } from '../../../core/ui-document/uiDocument.layout.ts';
import type { UiDocument, UiNode } from '../../../core/ui-document/uiDocument.types.ts';
import { bounds, end, center } from './precision.ts';
export const modes = { auto: '自动判断', horizontal: '横向', vertical: '纵向', grid: '网格', free: '解除并保留外观' };
export type Flow = keyof typeof modes;
export function convertFlow(doc: UiDocument, parent: UiNode, flow: Flow) {
  const frame = resolve(doc, parent)!.layout;
  const nodes = parent.childIds.map((id) => resolve(doc, id)!).filter((n) => n.visible && !n.props.ignoreLayout);
  if (flow === 'free') {
    Object.assign(parent.props, { flow, fitWidth: false, fitHeight: false });
    setUiNodeWorldRect(doc, parent, frame);
    for (const n of nodes) setUiNodeWorldRect(doc, doc.nodes[n.id], n.layout);
    return;
  }
  if (!nodes.length) return;
  const b = bounds(nodes.map((n) => n.layout));
  const lines: (typeof nodes)[] = [];
  for (const n of nodes.sort((a, b) => a.layout.y - b.layout.y)) {
    const line = lines.at(-1);
    if (!line || n.layout.y >= end(line[0].layout, 'y')) lines.push([n]);
    else line.push(n);
  }
  const columns = Math.max(...lines.map((line) => line.length));
  if (flow === 'auto') flow = lines.length === 1 ? 'horizontal' : columns === 1 ? 'vertical' : 'grid';
  const width = Math.max(...nodes.map((n) => n.layout.width)),
    height = Math.max(...nodes.map((n) => n.layout.height));
  const ordered =
    flow === 'grid'
      ? lines.flatMap((line) => line.sort((a, b) => a.layout.x - b.layout.x))
      : flow === 'horizontal'
        ? nodes.sort((a, b) => a.layout.x - b.layout.x)
        : nodes;
  const gap = (size: number, used: number, count: number) => Math.max(0, (size - used) / Math.max(1, count - 1));
  const grid = flow === 'grid';
  const alignment = (axis: 'x' | 'y') => {
    if (nodes.every((n) => Math.abs(n.layout[axis] - b[axis]) < 1)) return 'start';
    if (nodes.every((n) => Math.abs(center(n.layout, axis) - center(b, axis)) < 1)) return 'center';
    if (nodes.every((n) => Math.abs(end(n.layout, axis) - end(b, axis)) < 1)) return 'end';
    return 'start';
  };
  Object.assign(parent.props, {
    flow,
    columns,
    cellWidth: width,
    cellHeight: height,
    wrap: false,
    reverse: false,
    stretchCross: false,
    autoColumns: false,
    fitCells: false,
    justify: 'normal',
    alignX: flow === 'vertical' ? alignment('x') : 'start',
    alignY: flow === 'horizontal' ? alignment('y') : 'start',
    paddingLeft: Math.max(0, b.x - frame.x),
    paddingTop: Math.max(0, b.y - frame.y),
    paddingRight: Math.max(0, end(frame, 'x') - end(b, 'x')),
    paddingBottom: Math.max(0, end(frame, 'y') - end(b, 'y')),
    gapX: gap(
      b.width,
      grid ? width * columns : nodes.reduce((s, n) => s + n.layout.width, 0),
      grid ? columns : nodes.length,
    ),
    gapY: gap(
      b.height,
      grid ? height * lines.length : nodes.reduce((s, n) => s + n.layout.height, 0),
      grid ? lines.length : nodes.length,
    ),
  });
  const ids = new Set(ordered.map((n) => n.id));
  let i = 0;
  parent.childIds = parent.childIds.map((id) => (ids.has(id) ? ordered[i++].id : id));
}
