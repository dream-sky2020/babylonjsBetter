import type { UiAbsoluteLayout, UiDocument, UiNode } from './uiDocument.types.ts';

export const layoutDefaults = {
  flow: 'free', gapX: 8, gapY: 8, paddingTop: 0, paddingRight: 0, paddingBottom: 0, paddingLeft: 0,
  alignX: 'start', alignY: 'start', stretchCross: false, fitWidth: false, fitHeight: false,
  columns: 3, cellWidth: 80, cellHeight: 80, viewport: 'visible', editOverflow: false,
};

export function isFlow(node?: UiNode) {
  return !!node && (node.type === 'group' || node.type === 'panel') &&
    ['horizontal', 'vertical', 'grid'].includes(String(node.props.flow));
}

export function managedByParent(doc: UiDocument, node: UiNode) {
  return !!node.parentId && isFlow(doc.nodes[node.parentId]) && !node.props.ignoreLayout && node.visible;
}

type Size = { width: number; height: number };
type Box = Size & { x: number; y: number };
const offset = (alignment: string, extra: number) =>
  Math.max(0, extra) * (alignment === 'end' ? 1 : alignment === 'center' ? .5 : 0);

function sizeFor(child: UiNode, parent: Size): Size {
  const l = child.layout;
  if (l.mode === 'absolute') return { width: l.width, height: l.height };
  return {
    width: Math.max(8, parent.width * (l.anchorMax.x - l.anchorMin.x) + l.sizeDelta.x),
    height: Math.max(8, parent.height * (l.anchorMax.y - l.anchorMin.y) + l.sizeDelta.y),
  };
}

// Measure from authored sizes, then arrange. Stretch and fit never feed back into the saved rectangles.
export function planFlow(doc: UiDocument, node: UiNode, size: Size, ancestors = new Set<string>()): { size: Size; boxes: Map<string,Box>; extent: Size } {
  const p = { ...layoutDefaults, ...node.props };
  const horizontal = p.flow === 'horizontal', grid = p.flow === 'grid';
  const children = node.childIds.map(id => doc.nodes[id]).filter(c => c?.visible && !c.props.ignoreLayout && !ancestors.has(c.id));
  const columns = Math.max(1, Math.floor(p.columns));
  const rows = Math.ceil(children.length / columns);
  const cell = { width: Math.max(8,p.cellWidth), height: Math.max(8,p.cellHeight) };
  const px = p.paddingLeft + p.paddingRight, py = p.paddingTop + p.paddingBottom;
  const sizes = children.map(child => {
    if (grid) return cell;
    // A stretched child cannot define the same axis that its parent fits to content.
    const base = sizeFor(child,{width:p.fitWidth ? 0 : size.width, height:p.fitHeight ? 0 : size.height});
    if (!isFlow(child) || (!child.props.fitWidth && !child.props.fitHeight)) return base;
    return planFlow(doc, child, base, new Set(ancestors).add(node.id)).size;
  });
  const gaps = Math.max(0,children.length-1);
  const contentWidth = grid ? Math.min(columns,children.length)*(cell.width+p.gapX) - (rows ? p.gapX : 0)
    : horizontal ? sizes.reduce((sum,s) => sum+s.width,0) + gaps*p.gapX : Math.max(0,...sizes.map(s => s.width));
  const contentHeight = grid ? rows*(cell.height+p.gapY) - (rows ? p.gapY : 0)
    : horizontal ? Math.max(0,...sizes.map(s => s.height)) : sizes.reduce((sum,s) => sum+s.height,0) + gaps*p.gapY;
  const width = p.fitWidth ? Math.max(8,contentWidth+px) : size.width;
  const height = p.fitHeight ? Math.max(8,contentHeight+py) : size.height;
  let x = p.paddingLeft + offset(p.alignX,width-px-contentWidth);
  let y = p.paddingTop + offset(p.alignY,height-py-contentHeight);
  const boxes = new Map<string,Box>();
  children.forEach((child,i) => {
    const s = sizes[i];
    if (grid) {
      boxes.set(child.id,{ ...cell, x:x+(i%columns)*(cell.width+p.gapX), y:y+Math.floor(i/columns)*(cell.height+p.gapY) });
    } else if (horizontal) {
      const h = p.stretchCross ? Math.max(8,height-py) : s.height;
      boxes.set(child.id,{ x, y:p.paddingTop+offset(p.alignY,height-py-h), width:s.width, height:h });
      x += s.width+p.gapX;
    } else {
      const w = p.stretchCross ? Math.max(8,width-px) : s.width;
      boxes.set(child.id,{ x:p.paddingLeft+offset(p.alignX,width-px-w), y, width:w, height:s.height });
      y += s.height+p.gapY;
    }
  });
  return { size:{width,height}, boxes, extent:{width:contentWidth+px,height:contentHeight+py} };
}

export function applyFlow(doc: UiDocument, node: UiNode, layout: UiAbsoluteLayout, parent?: UiAbsoluteLayout) {
  if (parent && managedByParent(doc,node)) {
    const box = planFlow(doc,doc.nodes[node.parentId!],parent).boxes.get(node.id);
    if (box) return { ...layout, ...box, x:parent.x+box.x, y:parent.y+box.y };
  }
  if (!isFlow(node) || (!node.props.fitWidth && !node.props.fitHeight)) return layout;
  const size = planFlow(doc,node,layout).size;
  const pivot = node.layout.mode === 'absolute' ? {x:0,y:0} : node.layout.pivot;
  return { ...layout, ...size, x:layout.x+(layout.width-size.width)*pivot.x, y:layout.y+(layout.height-size.height)*pivot.y };
}
