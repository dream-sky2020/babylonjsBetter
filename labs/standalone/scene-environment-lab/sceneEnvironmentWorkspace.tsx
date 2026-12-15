import { createPortal } from 'react-dom';
import { DockWorkspace } from '../../../core/ui/editor-kit/DockWorkspace';
import { useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { defaultDockTree, dockLeaves, panels, validateDockTree, workspaceWidths, type DockNode, type PanelId } from './sceneEnvironmentDockLayout.ts';
type WorkspaceLayout = { objects: boolean; materials: boolean; textures: boolean; collapsed: Partial<Record<PanelId, boolean>>; tree: DockNode; width: number; inspectorWidth: number; edges: boolean };
const defaults: WorkspaceLayout = { objects: true, materials: true, textures: true, collapsed: {}, tree: defaultDockTree, width: 560, inspectorWidth: 300, edges: true };
const labels = { objects: '对象列表', materials: '材质列表', textures: '纹理列表' };
function normalize(value: Partial<WorkspaceLayout> | null): WorkspaceLayout {
  const result = { ...defaults, tree: validateDockTree(value?.tree), collapsed: {} as Partial<Record<PanelId, boolean>> };
  for (const key of [...panels, 'edges'] as const) if (typeof value?.[key] === 'boolean') result[key] = value[key];
  for (const panel of panels) result.collapsed[panel] = value?.collapsed?.[panel] === true;
  if (typeof value?.width === 'number' && Number.isFinite(value.width)) result.width = Math.max(180, Math.min(1200, value.width));
  if (typeof value?.inspectorWidth === 'number' && Number.isFinite(value.inspectorWidth)) {
    result.inspectorWidth = Math.max(240, Math.min(1200, value.inspectorWidth));
  }
  return result;
}
export function createWorkspacePreferences() {
  const key = 'scene-environment-lab:workspace:v2'; let value = defaults;
  try {
    const saved = localStorage.getItem(key);
    if (saved) value = normalize(JSON.parse(saved));
    else { const old = JSON.parse(localStorage.getItem('scene-environment-lab:workspace:v1') ?? '{}'); value = normalize({ ...old, width: Math.max(560, old.width ?? 560), collapsed: { objects: old.objectsCollapsed, materials: old.materialsCollapsed } }); }
  } catch { /* Use defaults when storage is unavailable. */ }
  const listeners = new Set<() => void>();
  return { getSnapshot: () => value, subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, change(patch: Partial<WorkspaceLayout>) {
    value = normalize({ ...value, ...patch }); try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Session preferences still work. */ } listeners.forEach(listener => listener());
  } };
}
export type WorkspacePreferences = ReturnType<typeof createWorkspacePreferences>;
export function WorkspaceButtons({ preferences }: { preferences: WorkspacePreferences }) {
  const layout = useSyncExternalStore(preferences.subscribe, preferences.getSnapshot);
  const arrange = (axis: 'x' | 'y') => { const [a, b, c] = dockLeaves(layout.tree); preferences.change({ tree: { id: 'main', axis, ratio: 1 / 3, first: a, second: { id: 'resources', axis, ratio: 0.5, first: b, second: c } }, width: axis === 'x' ? Math.max(660, layout.width) : layout.width }); };
  return <>{panels.map(panel => <button key={panel} aria-pressed={layout[panel]} onClick={() => preferences.change({ [panel]: !layout[panel] })}>{labels[panel]}</button>)}
    <button onClick={() => arrange('y')}>上下排列</button><button onClick={() => arrange('x')}>左右排列</button>
    <button onClick={() => preferences.change(defaults)}>恢复默认布局</button>
    <button aria-pressed={layout.edges} onClick={() => preferences.change({ edges: !layout.edges })}>选中边框</button></>;
}
export function EnvironmentWorkspace({ preferences, objects, materials, textures }: { preferences: WorkspacePreferences; objects: ReactNode; materials: ReactNode; textures: ReactNode }) {
  const layout = useSyncExternalStore(preferences.subscribe, preferences.getSnapshot);
  const visible = panels.filter(panel => layout[panel]);
  const workbench = document.querySelector<HTMLElement>('.scene-workbench')!;
  const [total, setTotal] = useState(() => workbench.clientWidth);
  const { left, right } = workspaceWidths(total, visible.length, layout.width, layout.inspectorWidth);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => setTotal(workbench.clientWidth));
    observer.observe(workbench);
    return () => observer.disconnect();
  }, [workbench]);
  useLayoutEffect(() => {
    workbench.style.setProperty('--environment-list-width', left + 'px');
    workbench.style.setProperty('--environment-inspector-width', right + 'px');
    window.dispatchEvent(new Event('resize'));
  }, [workbench, left, right]);

  const drag = useRef<{ x: number; width: number } | null>(null);
  function splitter(inspector: boolean) {
    const width = inspector ? right : left;
    const direction = inspector ? -1 : 1;
    const min = inspector ? 240 : visible.length > 1 ? 300 : 180;
    const max = inspector ? workspaceWidths(total, visible.length, left, 1200).right
      : Math.max(min, Math.min(1200, total - right - 260));
    const resize = (requested: number) => {
      const next = Math.max(min, Math.min(max, Math.round(requested)));
      if (next !== width) preferences.change(inspector ? { inspectorWidth: next } : { width: next });
    };
    return <div className={'environment-workspace-splitter' + (inspector ? ' inspector-splitter' : '')}
      role="separator" aria-label={inspector ? '调整 Inspector 宽度' : '调整左侧工作区宽度'}
      aria-orientation="vertical" aria-valuenow={width} aria-valuemin={Math.min(min, width)} aria-valuemax={max}
      tabIndex={0} title="拖动调整宽度，双击恢复默认宽度"
      onPointerDown={event => {
        if (event.button !== 0) return;
        drag.current = { x: event.clientX, width };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        if (drag.current && event.currentTarget.hasPointerCapture(event.pointerId)) {
          resize(drag.current.width + direction * (event.clientX - drag.current.x));
        }
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onDoubleClick={() => preferences.change(inspector ? { inspectorWidth: defaults.inspectorWidth } : { width: defaults.width })}
      onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        event.stopPropagation();
        resize(width + direction * (event.key === 'ArrowLeft' ? -20 : 20));
      }} />;
  }
  return <>
    {createPortal(splitter(true), workbench)}
    <div className="environment-workspace" hidden={!visible.length}>
    <DockWorkspace panels={panels} labels={labels} tree={layout.tree} visible={visible} collapsed={layout.collapsed}
      contents={{ objects, materials, textures }} classPrefix="environment"
      onTreeChange={tree => preferences.change({ tree })}
      onCollapse={panel => preferences.change({ collapsed: { ...layout.collapsed, [panel]: !layout.collapsed[panel] } })}
      onHide={panel => preferences.change({ [panel]: false })} />
      {splitter(false)}
    </div>
  </>;
}
