import { validateDockTree as validate, type DockNode as GenericDockNode } from '../../../core/ui/editor-kit/dockLayout.ts';
export { dockLeaves, dockRects, moveDockPanel, removeDockPanel, setDockRatio } from '../../../core/ui/editor-kit/dockLayout.ts';
export type { DockRect } from '../../../core/ui/editor-kit/dockLayout.ts';
// Keep saved widths independent of temporary window constraints.
export function workspaceWidths(total: number, count: number, preferredLeft: number, preferredRight: number) {
  const space = Math.max(0, total - 260);
  const minLeft = count === 0 ? 0 : count === 1 ? 180 : 300;
  const right = Math.max(240, Math.min(preferredRight, space - minLeft));
  const left = count ? Math.min(Math.max(minLeft, preferredLeft), Math.max(0, space - right)) : 0;
  return { left, right };
}

export type PanelId = 'objects' | 'materials' | 'textures';
export type DockNode = GenericDockNode<PanelId>;
export const panels: PanelId[] = ['objects', 'materials', 'textures'];
export const defaultDockTree: DockNode = { id: 'main', axis: 'x', ratio: .55, first: 'objects', second: { id: 'resources', axis: 'y', ratio: .5, first: 'materials', second: 'textures' } };
export function validateDockTree(value: unknown): DockNode { return validate(value, panels, defaultDockTree); }
