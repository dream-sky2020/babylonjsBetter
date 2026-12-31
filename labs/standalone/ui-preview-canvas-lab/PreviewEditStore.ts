import { UiDocumentStore } from '../../../core/ui-document/uiDocument.store.ts';
import { lookup } from '../../../core/ui-document/uiRuntimeView.ts';
import type { UiDocument, UiDefinition, UiRuntimeTree } from '@/core/ui-document';
import type { ScriptRuntime } from '@/core/ui-script/runtime';

type Undo = () => void;
function changed(a: unknown, b: unknown) {
  return !Object.is(a, b) && JSON.stringify(a) !== JSON.stringify(b);
}
function keys(a: object = {}, b: object = {}) {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) =>
    changed(Reflect.get(a, k), Reflect.get(b, k)),
  );
}
function assign(obj: object, key: string, value: unknown) {
  if (value === undefined) Reflect.deleteProperty(obj, key);
  else Reflect.set(obj, key, structuredClone(value));
}

/** Apply editor deltas to the live tree. Never persist a resolved view as a design document. */
export class PreviewEditStore extends UiDocumentStore {
  private tree: UiRuntimeTree;
  private scripts?: ScriptRuntime;
  private definition: (type: string) => UiDefinition | undefined;
  private changes = new Map<string, Map<string, Undo>>();
  private transaction?: Map<string, Map<string, Undo>>;
  private canvas?: { width: number; height: number };
  constructor(
    doc: UiDocument,
    tree: UiRuntimeTree,
    scripts: ScriptRuntime | undefined,
    definition: (type: string) => UiDefinition | undefined,
  ) {
    super(doc, false);
    this.tree = tree;
    this.scripts = scripts;
    this.definition = definition;
  }
  setViewport(canvas?: { width: number; height: number }) {
    this.canvas = canvas;
  }
  override getDocument() {
    const { document, values } = this.tree.getSnapshot();
    const nodes: UiDocument['nodes'] = {};
    for (const node of Object.values(document.nodes)) {
      const raw = this.tree.source.nodes[node.id];
      const props = { ...node.props };
      for (const field of this.definition(node.type)?.bindableFields ?? []) {
        const binding = node.bindings?.[field.key];
        if (!binding) continue;
        const value = lookup(values, binding.source) ?? binding.fallback;
        if (value != null && typeof value !== 'object') props[field.propertyPath] = value;
      }
      nodes[node.id] = { ...node, props, bindings: raw ? this.tree.inspectorBindings(node.id) : node.bindings };
    }
    return {
      ...document,
      nodes,
      canvas: { ...document.canvas, ...this.canvas },
      previewContext: { ...(this.scripts?.context ?? values) },
    };
  }
  modified(id: string) {
    return [...(this.changes.get(id)?.keys() ?? [])];
  }
  reset(id: string, field?: string) {
    const ops = this.changes.get(id);
    if (!ops || !this.tree.hasNode(id)) return;
    this.tree.batch(() => {
      for (const [key, undo] of [...ops.entries()].reverse()) {
        if (field && field !== key) continue;
        ops.delete(key);
        undo();
      }
    });
    this.scripts?.flush();
  }
  private remember(id: string, field: string, undo: Undo) {
    let edits = this.changes.get(id);
    if (!edits) {
      edits = new Map();
      this.changes.set(id, edits);
      this.tree.onRemove(id, () => this.changes.delete(id));
    }
    if (this.transaction) {
      let tx = this.transaction.get(id);
      if (!tx) {
        tx = new Map();
        this.transaction.set(id, tx);
      }
      const existing = edits.has(field);
      if (!tx.has(field))
        tx.set(field, () => {
          undo();
          if (!existing) edits.delete(field);
        });
    }
    if (!edits.has(field)) edits.set(field, undo);
  }
  override get inTransaction() {
    return !!this.transaction;
  }
  override beginTransaction() {
    this.transaction = new Map();
  }
  override commitTransaction() {
    const dirty = !!this.transaction?.size;
    this.transaction = undefined;
    return dirty;
  }
  override rollbackTransaction() {
    const tx = this.transaction;
    this.transaction = undefined;
    if (!tx?.size) return false;
    for (const [id, ops] of tx)
      if (this.tree.hasNode(id))
        this.tree.batch(() => {
          for (const undo of [...ops.values()].reverse()) undo();
        });
    return true;
  }
  override mutate(_label: string, edit: (draft: UiDocument) => void) {
    const tree = this.tree;
    const before = this.getDocument();
    const draft: UiDocument = structuredClone({ ...before, previewContext: undefined });
    draft.previewContext = { ...before.previewContext };
    edit(draft);
    let lists = false;
    tree.batch(() => {
      for (const n of Object.values(draft.nodes)) {
        const id = n.id,
          prev = before.nodes[id],
          raw = tree.source.nodes[id];
        if (!prev || !raw) continue;
        if (prev.parentId !== n.parentId) {
          const parent = prev.parentId;
          const index = (parent ? tree.source.nodes[parent].childIds : tree.source.rootIds).indexOf(id);
          this.remember(id, 'parentId', () => {
            if (parent && !tree.hasNode(parent)) return;
            tree.setParent(id, parent, false);
            tree.setSiblingIndex(id, index);
          });
          tree.setParent(id, n.parentId, false);
        }
        const update = (key: string, value: unknown, prop = false) => {
          const prior = Reflect.get(prop ? raw.props : raw, key);
          const slot = prop
            ? key === 'interactable'
              ? 'enabled'
              : raw.bindings?.['prop:' + key]
                ? 'prop:' + key
                : this.definition(n.type)?.bindableFields?.find((f) => f.propertyPath === key)?.key
            : key === 'visible'
              ? 'visible'
              : undefined;
          const binding = slot && raw.bindings?.[slot];
          const write = (v: unknown) =>
            tree.editFields(id, (target) => assign(prop ? target.props : target, key, v));
          this.remember(id, prop ? 'props.' + key : key, () => {
            write(prior);
            if (slot && binding) this.setBinding(id, slot, binding);
          });
          if (slot && binding) tree.writeField(id, key, value, slot);
          else write(value);
        };
        for (const key of ['name', 'note', 'visible', 'locked', 'opacity', 'cssText', 'layout'] as const)
          if (changed(prev[key], n[key])) update(key, n[key]);
        for (const k of keys(prev.props, n.props)) {
          if (k.startsWith('list')) lists = true;
          update(k, n.props[k], true);
        }
        for (const k of keys(prev.bindings, n.bindings)) {
          const original = prev.bindings?.[k];
          this.remember(id, 'bindings.' + k, () => this.setBinding(id, k, original));
          this.setBinding(id, k, n.bindings?.[k]);
        }
      }
      // Preserve hidden list sources and their position when reordering visual siblings.
      for (const [parent, ids] of [
        [null, draft.rootIds],
        ...Object.values(draft.nodes).map((n) => [n.id, n.childIds]),
      ] as [string | null, string[]][]) {
        if (!changed(parent ? before.nodes[parent]?.childIds : before.rootIds, ids)) continue;
        const children = parent ? tree.source.nodes[parent]?.childIds : tree.source.rootIds;
        if (!children) continue;
        const order = children.map((id) => (ids.includes(id) ? '' : id));
        let i = 0;
        order.forEach((key, index) => {
          const id = key || ids[i++];
          if (id && children[index] !== id) tree.setSiblingIndex(id, index);
        });
      }
    });
    if (keys(before.previewContext, draft.previewContext).length) {
      const values = draft.previewContext ?? {};
      if (this.scripts) this.scripts.update(values);
      else tree.update(values);
    } else if (lists) this.scripts?.flush();
  }
  private setBinding(id: string, key: string, value: unknown) {
    this.tree.setBinding(id, key);
    if (value) this.tree.editFields(id, (n) => assign((n.bindings ??= {}), key, value));
  }
}
