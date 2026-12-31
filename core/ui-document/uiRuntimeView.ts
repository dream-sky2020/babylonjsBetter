import type { UiDocument, UiNode } from './uiDocument.types.ts';
import { retargetUiControls } from './uiDocument.hierarchy.ts';

export type UiValues = Record<string, unknown>;
export type UiItemScope = { item: unknown; key: string | number; index: number; listId: string; sourceId: string };
export type RuntimeView = {
  document: UiDocument;
  values: UiValues;
  items: Map<string, UiItemScope>;
  warnings: string[];
};
export function lookup(obj: unknown, path: string): unknown {
  if (!obj || typeof obj !== 'object') return undefined;
  if (Object.hasOwn(obj, path)) return (obj as UiValues)[path];
  return path
    .split('.')
    .reduce<unknown>(
      (v, k) => (v && typeof v === 'object' && Object.hasOwn(v, k) ? (v as UiValues)[k] : undefined),
      obj,
    );
}
function flag(v: unknown) {
  return !(v === false || v === 'false' || v === '0' || !v);
}
export function local(path: string, s?: UiItemScope) {
  if (path === '$key') return s?.key;
  if (path === '$index') return s?.index;
  if (path === '$item') return s?.item;
  if (path.startsWith('$item.')) return lookup(s?.item, path.slice(6));
}
export function itemAction(action: string, s?: UiItemScope) {
  return s
    ? action.replace(/\{(\$(?:key|index|item(?:\.[^{}]+)?))\}/g, (_, path) => String(local(path, s) ?? ''))
    : action;
}
export function listData(source: unknown, n: UiNode, preview: boolean) {
  if (source !== undefined || !preview) return source;
  const count = Math.max(0, Math.min(100, Math.floor(Number(n.props.listPreviewCount) || 0)));
  const field = String(n.props.listKey || 'id');
  return Array.from({ length: count }, (_, i) => ({
    name: '示例 ' + (i + 1),
    count: i + 1,
    enabled: true,
    visible: true,
    [field]: 'demo-' + (i + 1),
  }));
}

// Expand only the view. The authored tree keeps the editable template and never receives generated rows.
export function runtimeView(
  base: UiDocument,
  values: UiValues,
  preview = false,
  previous?: RuntimeView,
  previousBase?: UiDocument,
  managed?: { lists: Set<string>; items: Map<string, UiItemScope> },
): RuntimeView {
  const nodes = { ...base.nodes },
    doc = { ...base, nodes };
  const warnings: string[] = [],
    items = new Map<string, UiItemScope>();
  const warn = (n: UiNode, reason: string) => warnings.push(n.name + ' (' + n.id + ') · ' + reason);
  function omit(id: string) {
    for (const child of base.nodes[id].childIds) omit(child);
    delete nodes[id];
  }
  function visit(
    sourceId: string,
    id: string,
    parentId: string | null,
    scope?: UiItemScope,
    remap?: Map<string, string>,
  ) {
    const original = base.nodes[sourceId];
    const liveItem = managed?.items.get(id);
    if (liveItem) scope = liveItem;
    const bindings = original.bindings ?? {};
    if (
      !scope &&
      !original.props.listSource &&
      original.props.interactable === undefined &&
      !Object.keys(bindings).length &&
      (!parentId || nodes[parentId].props.interactable !== false)
    ) {
      for (const child of original.childIds) visit(child, child, id);
      return;
    }
    const n = (nodes[id] = {
      ...original,
      id,
      parentId,
      childIds: [] as string[],
      props: { ...original.props },
      bindings: { ...bindings },
    });
    if (scope) {
      scope = liveItem ?? { ...scope, sourceId };
      items.set(id, scope);
      remap?.set(sourceId, id);
    }
    const read = (path: string) => (path.startsWith('$') ? local(path, scope) : lookup(values, path));
    for (const [key, b] of Object.entries(bindings)) {
      if (!b || typeof b.source !== 'string') {
        warn(n, '绑定格式错误');
        delete n.bindings[key];
        continue;
      }
      const v = read(b.source) ?? b.fallback;
      if (key === 'visible') {
        if (v != null) n.visible = flag(v);
      } else if (key === 'enabled') {
        if (v != null) n.props.interactable = flag(v);
      } else if (key.startsWith('prop:')) {
        const field = key.slice(5);
        if (
          v != null &&
          field &&
          !field.startsWith('list') &&
          !['__proto__', 'constructor', 'prototype'].includes(field)
        )
          n.props[field] = v;
      } else if (b.source.startsWith('$') || (!Object.hasOwn(values, b.source) && v !== undefined)) {
        n.bindings[key] = { source: '', fallback: v };
      }
    }
    if (parentId && nodes[parentId].props.interactable === false) n.props.interactable = false;
    const p = n.props;
    const list = (n.type === 'group' || n.type === 'panel') && !!p.listSource;
    const template = list ? String(p.listTemplate ?? '') : '';
    const valid = list && original.childIds.includes(template);
    if (list && !valid) warn(n, '动态列表需选择一个直接子节点作为条目');
    const generated = (child: string) => (remap ? parentIdForRow(id, child) : child);
    for (const child of original.childIds) {
      if (!valid || child !== template) {
        const childId = generated(child);
        n.childIds.push(childId);
        visit(child, childId, id, scope, remap);
        continue;
      }
      if (!remap) omit(template);
      if (managed?.lists.has(id)) {
        if (p.listHideEmpty && !original.childIds.some((k) => managed.items.get(k)?.listId === id))
          n.visible = false;
        continue;
      }
      const data = listData(read(String(p.listSource)), n, preview);
      if (!Array.isArray(data) && data != null) warn(n, '列表数据必须是数组');
      const seen = new Set<string>();
      const keyField = String(p.listKey || 'id');
      if (Array.isArray(data))
        data.forEach((item, index) => {
          const key = lookup(item, keyField);
          if (
            (typeof key !== 'string' && typeof key !== 'number') ||
            key === '' ||
            (typeof key === 'number' && !Number.isFinite(key))
          ) {
            warn(n, '第 ' + (index + 1) + ' 项缺少有效的 ' + keyField);
            return;
          }
          const token = typeof key === 'number' ? 'n' + key : 's' + key;
          if (seen.has(token)) {
            warn(n, '重复条目键 ' + token + '，已跳过');
            return;
          }
          seen.add(token);
          const root = parentIdForRow(id, token),
            ids = new Map<string, string>();
          n.childIds.push(root);
          visit(template, root, id, { key, item, index, listId: id, sourceId: template }, ids);
          retargetUiControls(doc, ids);
          // Keep the same node objects when the resolved fields are unchanged, even across reorders.
          if (previous && previousBase)
            for (const [src, key] of ids) {
              const old = previous.document.nodes[key],
                next = nodes[key];
              if (!old || previousBase.nodes[src] !== base.nodes[src] || previous.items.get(key)?.sourceId !== src)
                continue;
              if (
                old.visible !== next.visible ||
                old.childIds.length !== next.childIds.length ||
                next.childIds.some((v, i) => old.childIds[i] !== v)
              )
                continue;
              if (
                Object.keys(old.props).length !== Object.keys(next.props).length ||
                Object.entries(next.props).some(([k, v]) => old.props[k] !== v)
              )
                continue;
              if (
                Object.entries(next.bindings ?? {}).some(
                  ([k, v]) => old.bindings?.[k]?.fallback !== v.fallback || old.bindings?.[k]?.source !== v.source,
                )
              )
                continue;
              nodes[key] = old;
            }
        });
      if (p.listHideEmpty && !seen.size) n.visible = false;
    }
  }
  function parentIdForRow(parent: string, key: string) {
    let id = '@row/' + parent.length + ':' + parent + '/' + key.length + ':' + key;
    while (Object.hasOwn(base.nodes, id) || Object.hasOwn(nodes, id)) id += '~';
    return id;
  }
  for (const id of base.rootIds) visit(id, id, null);
  return { document: doc, items, values, warnings };
}
