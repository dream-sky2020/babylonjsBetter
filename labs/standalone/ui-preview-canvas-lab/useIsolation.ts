import { useCallback, useMemo, useState, useEffect, useRef, type RefObject } from 'react';
import type { UiDocument, UiResolvedNode } from '@/core/ui-document';
import { inside } from './precision';
type View = { zoom: number; panX: number; panY: number };
export function useIsolation(
  preset: UiDocument | undefined,
  editMode: boolean,
  selectedIds: string[],
  setSelectedIds: React.Dispatch<React.SetStateAction<string[]>>,
  viewport: View,
  setViewport: (v: View) => void,
  autoFit: boolean,
  setAutoFit: (v: boolean) => void,
  canvasShellRef: RefObject<HTMLElement | null>,
) {
  const viewsBeforeIsolation = useRef<{ zoom: number; panX: number; panY: number; auto: boolean }[]>([]);
  const [isolated, isolate] = useState<string[]>([]);
  const [muted, mute] = useState<string[]>([]);
  const exitIsolation = useCallback(() => {
    const view = viewsBeforeIsolation.current.pop();
    if (view) {
      setViewport(view);
      setAutoFit(view.auto);
    }
    isolate((stack) => stack.slice(0, -1));
  }, [setViewport, setAutoFit]);
  const scope = editMode && preset?.nodes[isolated.at(-1) ?? ''] ? isolated.at(-1)! : '';
  const hidden = useMemo(
    () =>
      new Set(
        !preset || !editMode
          ? []
          : Object.keys(preset.nodes).filter(
              (id) => (scope && !inside(preset, id, scope)) || muted.some((root) => inside(preset, id, root)),
            ),
      ),
    [scope, muted, preset, editMode],
  );
  useEffect(() => {
    if (preset && selectedIds.some((id) => !preset.nodes[id]))
      setSelectedIds((ids) => ids.filter((id) => preset.nodes[id]));
    if (preset && isolated.length && !preset.nodes[isolated.at(-1)!]) exitIsolation();
  }, [preset, selectedIds, isolated, exitIsolation]);

  function enterIsolation(parent: UiResolvedNode) {
    if (!preset) return;
    viewsBeforeIsolation.current.push({ ...viewport, auto: autoFit });
    isolate((old) => [...old, parent.id]);
    setSelectedIds([parent.id]);
    mute((old) => old.filter((id) => !inside(preset, parent.id, id)));
    const shell = canvasShellRef.current;
    if (!shell) return;
    const r = parent.layout;
    const zoom = Math.max(0.1, Math.min(3, (shell.clientWidth - 100) / r.width, (shell.clientHeight - 100) / r.height));
    setAutoFit(false);
    setViewport({
      zoom,
      panX: (preset.canvas.width / 2 - r.x - r.width / 2) * zoom,
      panY: (preset.canvas.height / 2 - r.y - r.height / 2) * zoom,
    });
  }
  function toggleHidden(targets: string[], parentId: string | null) {
    if (!targets.length) {
      mute([]);
      return;
    }
    mute((old) =>
      parentId && old.includes(parentId) ? old.filter((id) => id !== parentId) : [...new Set([...old, ...targets])],
    );
    setSelectedIds([]);
  }
  function resetVisibility() {
    viewsBeforeIsolation.current = [];
    isolate([]);
    mute([]);
  }
  return { scope, hidden, muted, exitIsolation, resetVisibility, toggleHidden, enterIsolation };
}
