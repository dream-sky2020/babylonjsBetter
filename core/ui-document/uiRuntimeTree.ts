import type { UiDocument, UiLayout, UiNode } from './uiDocument.types.ts';
import { cloneUiDocument } from './uiDocument.ts';
import { retargetUiControls } from './uiDocument.hierarchy.ts';
import { resolveUiNodeLayout, setUiNodeWorldRect } from './uiDocument.layout.ts';
import { local, lookup, runtimeView, type UiValues, type RuntimeView, type UiItemScope } from './uiRuntimeView.ts';

type CreateNode = Pick<UiNode, 'id' | 'type'> & Partial<Omit<UiNode, 'childIds' | 'id' | 'type'>>;
type CopyOptions = { id: string; parentId?: string | null };
type Draft = { doc: UiDocument; values: UiValues; changed: Set<string>; removed: Set<string> };
type Listener = () => void;

/** Per-overlay mutable API. Synchronous transactions publish one snapshot with no editor history. */
export class UiRuntimeTree {
  #base: UiDocument;
  #view: RuntimeView;
  #draft?: Draft;
  #listeners = new Set<Listener>();
  #cleanup = new Map<string, Set<Listener>>();
  #closed = false;
  readonly #preview: boolean;
  constructor(doc: UiDocument, values: UiValues = {}, preview = false) {
    this.#base = cloneUiDocument(doc);
    this.#preview = preview;
    this.#view = runtimeView(this.#base, values, preview);
  }
  readonly managed = { lists: new Set<string>(), items: new Map<string, UiItemScope>() };
  get preview() {
    return this.#preview;
  }
  /** Raw definitions retain bindings, hidden list templates and draft edits. */
  get source(): Readonly<UiDocument> {
    return this.#source();
  }
  get inBatch() {
    return !!this.#draft;
  }
  #alive() {
    if (this.#closed) throw Error('UI 实例已释放');
  }
  getSnapshot = () => {
    this.#alive();
    return this.#view;
  };
  subscribe = (fn: Listener) => {
    this.#alive();
    this.#listeners.add(fn);
    return () => {
      this.#listeners.delete(fn);
    };
  };
  #source() {
    this.#alive();
    return this.#draft?.doc ?? this.#base;
  }
  #require(id: string) {
    const doc = this.#source();
    if (!Object.hasOwn(doc.nodes, id)) throw Error('找不到可写节点 ' + id + '，动态条目请通过数组更新');
    return doc.nodes[id];
  }
  #edit(id: string) {
    const n = this.#require(id),
      draft = this.#draft!;
    if (!draft.changed.has(id)) {
      draft.changed.add(id);
      draft.doc.nodes[id] = structuredClone(n);
    }
    return draft.doc.nodes[id];
  }
  #siblings(parent: string | null) {
    return parent === null ? this.#draft!.doc.rootIds : this.#edit(parent).childIds;
  }
  #checkId(id: string) {
    if (!id?.trim() || id in this.#source().nodes || this.#view.items.has(id))
      throw Error('节点 ID 为空、保留或重复：' + id);
  }
  #release(id: string) {
    const callbacks = this.#cleanup.get(id);
    this.#cleanup.delete(id);
    callbacks?.forEach((fn) => {
      try {
        fn();
      } catch (err) {
        console.error(err);
      }
    });
  }
  onRemove(id: string, cleanup: Listener) {
    if (!this.hasNode(id)) throw Error('找不到节点 ' + id);
    const set = this.#cleanup.get(id) ?? new Set<Listener>();
    set.add(cleanup);
    this.#cleanup.set(id, set);
    return () => {
      set.delete(cleanup);
      if (!set.size && this.#cleanup.get(id) === set) this.#cleanup.delete(id);
    };
  }
  batch(fn: (tree: UiRuntimeTree) => void) {
    this.#alive();
    if (fn.constructor.name === 'AsyncFunction') throw Error('UI 批处理只支持同步操作');
    if (this.#draft) {
      fn(this);
      return;
    }
    const d: Draft = {
      doc: { ...this.#base, nodes: { ...this.#base.nodes }, rootIds: [...this.#base.rootIds] },
      values: this.#view.values,
      changed: new Set(),
      removed: new Set(),
    };
    this.#draft = d;
    try {
      const result: unknown = fn(this);
      if (result instanceof Promise) throw Error('UI 批处理只支持同步操作');
      const view = runtimeView(d.doc, d.values, this.#preview, this.#view, this.#base, this.managed);
      this.#base = d.doc;
      this.#view = view;
    } catch (error) {
      this.#draft = undefined;
      for (const id of [...this.#cleanup.keys()]) if (!this.hasNode(id)) this.#release(id);
      throw error;
    } finally {
      this.#draft = undefined;
    }
    for (const [key, s] of this.#suspended) if (d.removed.has(s.id)) this.#suspended.delete(key);
    for (const id of [...this.#cleanup.keys()]) if (d.removed.has(id) || !this.hasNode(id)) this.#release(id);
    this.#listeners.forEach((fn) => fn());
  }
  #bindingValue(id: string, path: string, values: UiValues) {
    return path.startsWith('$')
      ? local(path, this.managed.items.get(id) ?? this.#view.items.get(id))
      : lookup(values, path);
  }
  // Suspend only the written slot until its source actually changes.
  #suspended = new Map<
    string,
    { id: string; slot: string; binding: NonNullable<UiNode['bindings']>[string]; value: unknown }
  >();
  writeField(id: string, field: string, value: unknown, slot = field) {
    const binding = this.#require(id).bindings?.[slot];
    this.batch(() => {
      const node = this.#edit(id);
      if (binding) delete node.bindings?.[slot];
      if (field === 'visible') node.visible = Boolean(value);
      else if (field === 'opacity') node.opacity = Number(value);
      else if (field === 'name') node.name = String(value);
      else node.props[field] = value;
    });
    if (binding)
      this.#suspended.set(JSON.stringify([id, slot]), {
        id,
        slot,
        binding,
        value: this.#bindingValue(id, binding.source, this.#view.values),
      });
    return binding;
  }
  /** Include suspended sources so editing a preview override keeps its binding inspectable. */
  inspectorBindings(id: string) {
    const bindings = { ...this.#require(id).bindings };
    for (const entry of this.#suspended.values()) {
      if (entry.id === id) bindings[entry.slot] = entry.binding;
    }
    return bindings;
  }
  setBinding(id: string, slot: string, source?: string) {
    this.#suspended.delete(JSON.stringify([id, slot]));
    this.batch(() => {
      const node = this.#edit(id);
      if (source) (node.bindings ??= {})[slot] = { source };
      else delete node.bindings?.[slot];
    });
  }
  update(values: UiValues) {
    this.#alive();
    if (this.#suspended.size && !this.#draft) return this.batch(() => this.update(values));
    if (this.#draft) {
      for (const [key, s] of this.#suspended) {
        if (!this.hasNode(s.id)) this.#suspended.delete(key);
        else if (!Object.is(this.#bindingValue(s.id, s.binding.source, values), s.value)) {
          (this.#edit(s.id).bindings ??= {})[s.slot] = s.binding;
          this.#suspended.delete(key);
        }
      }
      this.#draft.values = values;
      return;
    }
    // Context-only refreshes keep the authored tree intact.
    this.#view = runtimeView(this.#base, values, this.#preview, this.#view, this.#base, this.managed);
    for (const id of [...this.#cleanup.keys()]) if (!this.hasNode(id)) this.#release(id);
    this.#listeners.forEach((fn) => fn());
  }
  getNode(id: string): UiNode | undefined {
    const doc = this.#source();
    const n =
      !this.#draft && Object.hasOwn(this.#view.document.nodes, id)
        ? this.#view.document.nodes[id]
        : Object.hasOwn(doc.nodes, id)
          ? doc.nodes[id]
          : undefined;
    return n ? structuredClone(n) : undefined;
  }
  hasNode(id: string) {
    return (
      !this.#closed &&
      (Object.hasOwn(this.#source().nodes, id) || (!this.#draft?.removed.has(id) && this.#view.items.has(id)))
    );
  }
  getChildren(parentId: string | null = null) {
    const doc = this.#draft?.doc ?? this.getSnapshot().document;
    const ids = parentId === null ? doc.rootIds : (doc.nodes[parentId]?.childIds ?? []);
    return ids.map((id) => structuredClone(doc.nodes[id]));
  }
  findNodes(test: (n: UiNode) => boolean) {
    return Object.values(this.#draft?.doc.nodes ?? this.getSnapshot().document.nodes)
      .map((n) => structuredClone(n))
      .filter(test);
  }
  createNode(input: CreateNode) {
    this.batch(() => {
      const { id, type, parentId = null } = input;
      this.#checkId(id);
      if (!type.trim()) throw Error('节点类型不能为空');
      const siblings = this.#siblings(parentId);
      const n: UiNode = {
        name: id,
        definitionVersion: 1,
        visible: true,
        opacity: 1,
        locked: false,
        props: {},
        layout: { mode: 'absolute', x: 0, y: 0, width: 160, height: 48, zIndex: 0 },
        ...structuredClone(input),
        id,
        type,
        parentId,
        childIds: [],
      };
      this.#source().nodes[id] = n;
      siblings.push(id);
    });
    return input.id;
  }
  removeNode(id: string) {
    this.batch(() => {
      const n = this.#require(id),
        siblings = this.#siblings(n.parentId);
      siblings.splice(siblings.indexOf(id), 1);
      const drop = (key: string) => {
        const doc = this.#source();
        doc.nodes[key].childIds.forEach(drop);
        delete doc.nodes[key];
        this.#draft!.removed.add(key);
      };
      drop(id);
    });
  }
  clearChildren(id: string | null) {
    this.batch(() => {
      for (const key of [...this.#siblings(id)]) this.removeNode(key);
    });
  }
  editFields(id: string, edit: (node: Omit<UiNode, 'id' | 'type' | 'childIds' | 'parentId'>) => void) {
    this.batch(() => edit(this.#edit(id)));
  }
  setLocked(id: string, locked: boolean) {
    this.batch(() => {
      this.#edit(id).locked = locked;
    });
  }
  setVisible(id: string, v: boolean) {
    this.batch(() => {
      this.#edit(id).visible = v;
    });
  }
  setEnabled(id: string, v: boolean) {
    this.setProps(id, { interactable: v });
  }
  setProps(id: string, props: UiValues) {
    this.batch(() => {
      const n = this.#edit(id);
      n.props = { ...n.props, ...structuredClone(props) };
    });
  }
  resize(id: string, width: number, height: number) {
    this.batch(() => {
      const n = this.#edit(id),
        doc = this.#source();
      const l = resolveUiNodeLayout(doc, n)?.layout;
      if (l) setUiNodeWorldRect(doc, n, { ...l, width, height });
    });
  }
  setLayout(id: string, layout: UiLayout) {
    this.batch(() => {
      this.#edit(id).layout = structuredClone(layout);
    });
  }
  setSiblingIndex(id: string, index: number) {
    this.batch(() => {
      const ids = this.#siblings(this.#require(id).parentId);
      ids.splice(ids.indexOf(id), 1);
      ids.splice(Math.max(0, Math.trunc(index)), 0, id);
    });
  }
  setParent(id: string, parentId: string | null, keepWorld = true) {
    this.batch(() => {
      const n = this.#edit(id),
        doc = this.#source();
      for (let p = parentId; p !== null; p = this.#require(p).parentId)
        if (p === id) throw Error('不能形成循环层级');
      if (n.parentId === parentId) return;
      const rect = keepWorld ? resolveUiNodeLayout(doc, n)?.layout : undefined,
        old = this.#siblings(n.parentId);
      old.splice(old.indexOf(id), 1);
      this.#siblings(parentId).push(id);
      n.parentId = parentId;
      if (rect) setUiNodeWorldRect(doc, n, rect);
    });
  }
  cloneNode(source: string, options: CopyOptions) {
    return this.#copy(source, options, false);
  }
  cloneSubtree(source: string, options: CopyOptions) {
    return this.#copy(source, options, true);
  }
  #copy(source: string, options: CopyOptions, deep: boolean) {
    const ids = new Map<string, string>();
    this.batch(() => {
      const original = this.#require(source);
      const parent = options.parentId === undefined ? original.parentId : options.parentId;
      const copy = (src: string, id: string, parentId: string | null) => {
        const n = this.#require(src);
        const children = [...n.childIds];
        this.createNode({ ...n, id, parentId });
        ids.set(src, id);
        if (deep) for (const child of children) copy(child, options.id + '/' + child, id);
        else {
          delete this.#source().nodes[id].props.listSource;
          delete this.#source().nodes[id].props.listTemplate;
        }
      };
      for (let p = parent; p !== null; p = this.#require(p).parentId)
        if (p === source) throw Error('不能复制到自身子树中');
      copy(source, options.id, parent);
      retargetUiControls(this.#source(), ids);
    });
    return { id: options.id, ids };
  }
  dispose() {
    if (this.#closed) return;
    if (this.#draft) throw Error('不能在批处理中释放 UI 实例');
    this.#closed = true;
    this.managed.lists.clear();
    this.managed.items.clear();
    this.#listeners.clear();
    for (const id of [...this.#cleanup.keys()]) this.#release(id);
    this.#base = { ...this.#base, nodes: {}, rootIds: [], previewContext: undefined };
    this.#view = runtimeView(this.#base, {});
  }
}
