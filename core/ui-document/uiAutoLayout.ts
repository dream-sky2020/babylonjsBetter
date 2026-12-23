import { solveFlow } from './flowSolver.ts';
import type { UiAbsoluteLayout, UiDocument, UiNode } from './uiDocument.types.ts';

export const layoutDefaults = {
  flow: 'free',
  gapX: 8,
  gapY: 8,
  paddingTop: 0,
  paddingRight: 0,
  paddingBottom: 0,
  paddingLeft: 0,
  alignX: 'start',
  alignY: 'start',
  stretchCross: false,
  fitWidth: false,
  fitHeight: false,
  wrap: false,
  reverse: false,
  justify: 'normal',
  baseline: false,
  autoColumns: false,
  fitCells: false,
  lastAlign: 'start',
  columns: 3,
  cellWidth: 80,
  cellHeight: 80,
  viewport: 'visible',
  editOverflow: false,
};

export function isFlow(node?: UiNode) {
  return (
    !!node &&
    (node.type === 'group' || node.type === 'panel') &&
    ['horizontal', 'vertical', 'grid'].includes(String(node.props.flow))
  );
}

export function managedByParent(doc: UiDocument, node: UiNode) {
  return !!node.parentId && isFlow(doc.nodes[node.parentId]) && !node.props.ignoreLayout && node.visible;
}

type Size = { width: number; height: number };
type Box = Size & { x: number; y: number };
function sizeFor(child: UiNode, parent: Size): Size {
  const l = child.layout;
  if (l.mode === 'absolute') return { width: l.width, height: l.height };
  return {
    width: Math.max(8, parent.width * (l.anchorMax.x - l.anchorMin.x) + l.sizeDelta.x),
    height: Math.max(8, parent.height * (l.anchorMax.y - l.anchorMin.y) + l.sizeDelta.y),
  };
}

// Measure from authored sizes, then arrange. Stretch and fit never feed back into the saved rectangles.
export function planFlow(
  doc: UiDocument,
  node: UiNode,
  size: Size,
  ancestors = new Set<string>(),
): { size: Size; boxes: Map<string, Box>; extent: Size } {
  const p = { ...layoutDefaults, ...node.props };

  const children = node.childIds
    .map((id) => doc.nodes[id])
    .filter((c) => c?.visible && !c.props.ignoreLayout && !ancestors.has(c.id));
  const sizes = children.map((child) => {
    // A stretched child cannot define the same axis that its parent fits to content.
    const base = sizeFor(child, { width: p.fitWidth ? 0 : size.width, height: p.fitHeight ? 0 : size.height });
    if (!isFlow(child) || (!child.props.fitWidth && !child.props.fitHeight)) return base;
    return planFlow(doc, child, base, new Set(ancestors).add(node.id)).size;
  });
  return solveFlow(p, size, children, sizes);
}

export function applyFlow(doc: UiDocument, node: UiNode, layout: UiAbsoluteLayout, parent?: UiAbsoluteLayout) {
  if (parent && managedByParent(doc, node)) {
    const box = planFlow(doc, doc.nodes[node.parentId!], parent).boxes.get(node.id);
    if (box) return { ...layout, ...box, x: parent.x + box.x, y: parent.y + box.y };
  }
  if (!isFlow(node) || (!node.props.fitWidth && !node.props.fitHeight)) return layout;
  const size = planFlow(doc, node, layout).size;
  const pivot = node.layout.mode === 'absolute' ? { x: 0, y: 0 } : node.layout.pivot;
  return {
    ...layout,
    ...size,
    x: layout.x + (layout.width - size.width) * pivot.x,
    y: layout.y + (layout.height - size.height) * pivot.y,
  };
}
