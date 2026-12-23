import { arrange } from './precision';
import { convertFlow, type Flow } from './conversion';
import {
  resolveUiNode,
  setUiNodeWorldRect,
  type UiDocumentStore,
  type UiResolvedNode,
  type UiNode,
} from '@/core/ui-document';
const selectionBounds = (nodes: UiResolvedNode[]) => {
  const left = Math.min(...nodes.map((node) => node.layout.x));
  const top = Math.min(...nodes.map((node) => node.layout.y));
  const right = Math.max(...nodes.map((node) => node.layout.x + node.layout.width));
  const bottom = Math.max(...nodes.map((node) => node.layout.y + node.layout.height));
  return { left, top, right, bottom, centerX: (left + right) / 2, centerY: (top + bottom) / 2 };
};

export function selectionCommands(
  store: UiDocumentStore | undefined,
  selectedIds: string[],
  selected: UiNode | undefined,
  setSelectedIds: (ids: string[]) => void,
  refresh: () => void,
) {
  const alignSelection = (mode: 'left' | 'center-x' | 'right' | 'top' | 'center-y' | 'bottom') => {
    store?.mutate('对齐 UI 节点', (doc) => arrange(doc, selectedIds, mode));
  };
  const groupSelection = (flow?: Flow) => {
    if (!store || selectedIds.length < 2) return;
    const document = store.getDocument();
    const selectedSet = new Set(selectedIds);
    const topLevelIds = selectedIds.filter((id) => {
      let parentId = document.nodes[id]?.parentId;
      while (parentId) {
        if (selectedSet.has(parentId)) return false;
        parentId = document.nodes[parentId]?.parentId ?? null;
      }
      return Boolean(document.nodes[id]);
    });
    const resolved = topLevelIds
      .map((id) => resolveUiNode(document, id))
      .filter((node): node is UiResolvedNode => Boolean(node));
    if (resolved.length < 2 || resolved.some((node) => node.locked)) return;
    const commonParentId = document.nodes[topLevelIds[0]].parentId;
    const parentId = topLevelIds.every((id) => document.nodes[id].parentId === commonParentId) ? commonParentId : null;
    const parentRect = parentId ? resolveUiNode(document, parentId)?.layout : undefined;
    const bounds = selectionBounds(resolved);
    let index = 1;
    while (document.nodes[`group-${index}`]) index += 1;
    const id = `group-${index}`;
    store.mutate('创建 Group', (draft) => {
      topLevelIds.forEach((nodeId) => {
        const node = draft.nodes[nodeId];
        if (!node) return;
        if (node.parentId) {
          const parent = draft.nodes[node.parentId];
          if (parent) parent.childIds = parent.childIds.filter((childId) => childId !== nodeId);
        } else draft.rootIds = draft.rootIds.filter((rootId) => rootId !== nodeId);
      });
      draft.nodes[id] = {
        id,
        type: 'group',
        definitionVersion: 1,
        name: `Group ${index}`,
        parentId,
        childIds: [...topLevelIds],
        layout: {
          mode: 'absolute',
          x: Math.round(bounds.left - (parentRect?.x ?? 0)),
          y: Math.round(bounds.top - (parentRect?.y ?? 0)),
          width: Math.max(8, Math.round(bounds.right - bounds.left)),
          height: Math.max(8, Math.round(bounds.bottom - bounds.top)),
          zIndex: Math.min(...resolved.map((node) => node.layout.zIndex)),
        },
        visible: true,
        locked: false,
        opacity: 1,
        props: {},
      };
      (parentId ? draft.nodes[parentId].childIds : draft.rootIds).push(id);
      topLevelIds.forEach((nodeId) => {
        const node = draft.nodes[nodeId];
        const world = resolved.find((item) => item.id === nodeId);
        if (node && world) {
          node.parentId = id;
          setUiNodeWorldRect(draft, node, world.layout);
        }
      });
      if (flow) convertFlow(draft, draft.nodes[id], flow);
    });
    setSelectedIds([id]);
    refresh();
  };
  const ungroupSelected = () => {
    if (!store || selected?.type !== 'group') return;
    const document = store.getDocument();
    const group = document.nodes[selected.id];
    const groupWorld = resolveUiNode(document, group);
    if (!group || !groupWorld) return;
    const childIds = [...group.childIds];
    const worlds = new Map(childIds.map((id) => [id, resolveUiNode(document, id)?.layout]));
    store.mutate('取消 Group', (draft) => {
      const current = draft.nodes[group.id];
      if (!current) return;
      if (current.parentId) {
        const parent = draft.nodes[current.parentId];
        if (parent) parent.childIds = parent.childIds.flatMap((id) => (id === current.id ? childIds : [id]));
      } else draft.rootIds = draft.rootIds.flatMap((id) => (id === current.id ? childIds : [id]));
      childIds.forEach((childId) => {
        const child = draft.nodes[childId];
        const world = worlds.get(childId);
        if (child && world) {
          child.parentId = current.parentId;
          setUiNodeWorldRect(draft, child, world);
        }
      });
      delete draft.nodes[current.id];
    });
    setSelectedIds(childIds);
    refresh();
  };
  return { alignSelection, groupSelection, ungroupSelected };
}
