import type { UINode, UIScript, ScriptClass } from './index.ts';
import type { ScriptRuntime, Entry } from './runtime.ts';
import { listData, lookup, local, type UiValues } from '../ui-document/uiRuntimeView.ts';
import { remapScriptPaths } from '../ui-document/scriptReferences.ts';
import { retargetUiControls } from '../ui-document/uiDocument.hierarchy.ts';
import type { UiNode } from '../ui-document/uiDocument.types.ts';

type Target = { readonly isValid: boolean; onDispose(fn: () => void): () => void };
type Key = string | number;
type Row = { listId: string; key: Key; item: unknown; index: number };
export type InstantiateOptions = {
  parent?: UINode | null;
  name?: string;
  visible?: boolean;
  position?: { x: number; y: number };
  inputs?: UiValues;
};

export class UIRefMap<K, T extends Target> implements Iterable<[K, T]> {
  private data = new Map<K, T>();
  private stops = new Map<K, () => void>();
  get size() {
    return this.data.size;
  }
  get(key: K) {
    return this.data.get(key);
  }
  has(key: K) {
    return this.data.has(key);
  }
  set(key: K, value: T) {
    if (!value.isValid) throw Error('无法注册已失效的引用');
    this.delete(key);
    this.data.set(key, value);
    this.stops.set(
      key,
      value.onDispose(() => {
        if (this.get(key) === value) this.delete(key);
      }),
    );
    return this;
  }
  delete(key: K) {
    this.stops.get(key)?.();
    this.stops.delete(key);
    return this.data.delete(key);
  }
  clear() {
    for (const k of this.data.keys()) this.delete(k);
  }
  keys() {
    return this.data.keys();
  }
  values() {
    return this.data.values();
  }
  entries() {
    return this.data.entries();
  }
  [Symbol.iterator]() {
    return this.entries();
  }
}
export class UIRefList<T extends Target> implements Iterable<T> {
  private refs = new UIRefMap<T, T>();
  get length() {
    return this.refs.size;
  }
  add(value: T) {
    this.refs.set(value, value);
    return this;
  }
  remove(value: T) {
    return this.refs.delete(value);
  }
  clear() {
    this.refs.clear();
  }
  [Symbol.iterator]() {
    return this.refs.values();
  }
}

export class UINodeInstance {
  readonly nodes = new UIRefMap<string, UINode>();
  readonly scripts = new UIRefMap<string, UIScript>();
  private disposed = false;
  private cleanup = new Set<() => void>();
  readonly root: UINode;
  readonly id: string;
  readonly sourceId: string;
  readonly ui: ScriptRuntime;
  row?: Row;
  constructor(ui: ScriptRuntime, id: string, sourceId: string) {
    this.ui = ui;
    this.id = id;
    this.sourceId = sourceId;
    this.root = ui.requireNode(id);
  }
  get isValid() {
    return !this.disposed && this.root.isValid;
  }
  findNode(id: string) {
    return this.nodes.get(id);
  }
  getScripts<T extends UIScript>(type: ScriptClass<T>): T[] {
    return [...this.scripts.values()].filter((s): s is T => s instanceof type);
  }
  getScript<T extends UIScript>(type: ScriptClass<T>): T | undefined;
  getScript(id: string): UIScript | undefined;
  getScript(type: ScriptClass | string) {
    if (typeof type === 'string') return this.scripts.get(type);
    const matches = this.getScripts(type);
    if (matches.length > 1) this.ui.log('警告', this.id, '多个同类脚本，请指定实例名 ' + type.name);
    return matches[0];
  }
  setInputs(values: UiValues, id?: string) {
    for (const [key, s] of this.scripts) if (!id || id === key) this.ui.setInputs(values, s.id);
  }
  private path(path: string) {
    const dot = path.indexOf('.');
    const s = dot < 0 ? this.scripts.values().next().value : this.getScript(path.slice(0, dot));
    if (!s) throw Error('实例找不到脚本 ' + path);
    return s.id + '.' + path.slice(dot + 1);
  }
  call(path: string, ...args: unknown[]) {
    return this.ui.call(this.path(path), ...args);
  }
  on<T>(path: string, listener: (value: T) => void) {
    return this.ui.on(this.path(path), listener);
  }
  onDispose(fn: () => void) {
    this.cleanup.add(fn);
    return () => {
      this.cleanup.delete(fn);
    };
  }
  onDestroy(fn: () => void) {
    return this.onDispose(fn);
  }
  destroy() {
    if (this.isValid) this.root.destroy();
  }
  release() {
    if (this.disposed) return;
    this.disposed = true;
    for (const s of [...this.scripts.values()].reverse()) this.ui.remove(s);
    for (const fn of this.cleanup)
      try {
        fn();
      } catch (e) {
        this.ui.log('错误', this.id, String(e));
      }
    this.cleanup.clear();
    this.nodes.clear();
    this.scripts.clear();
  }
}

export class UIListController {
  private rows = new UIRefMap<Key, UINodeInstance>();
  private added = new Set<(i: UINodeInstance) => void>();
  private removed = new Set<(i: UINodeInstance) => void>();
  private ordered: UINodeInstance[] = [];
  get instances() {
    return this.ordered.filter((i) => i.isValid);
  }
  getByKey(key: Key) {
    return this.rows.get(key);
  }
  onCreated(fn: (instance: UINodeInstance) => void) {
    this.added.add(fn);
    for (const i of this.instances) fn(i);
    return () => this.added.delete(fn);
  }
  onRemoved(fn: (instance: UINodeInstance) => void) {
    this.removed.add(fn);
    return () => this.removed.delete(fn);
  }
  commit(next: UINodeInstance[]) {
    const kept = new Set(next);
    const stale = this.ordered.filter((i) => !kept.has(i));
    this.ordered = next;
    for (const i of stale) i.destroy();
    for (const i of next) {
      const key = i.row!.key;
      if (this.rows.get(key) === i) continue;
      this.rows.set(key, i);
      i.onDispose(() => {
        for (const fn of this.removed) fn(i);
      });
      for (const fn of this.added)
        try {
          fn(i);
        } catch (e) {
          i.ui.log('错误', i.id, String(e));
        }
    }
  }
}

function template(n: UiNode) {
  const id = String(n.props.listTemplate ?? '');
  return (n.type === 'group' || n.type === 'panel') && n.props.listSource && n.childIds.includes(id) ? id : '';
}
export class UIInstanceManager {
  private ui: ScriptRuntime;
  private definitions = new Map<string, Entry>();
  private byNode = new Map<string, Set<Entry>>();
  private nodeOwner = new Map<string, UINodeInstance>();
  private origins = new Map<string, string>();
  private scriptNames = new Map<string, string>();
  private lists = new Map<string, UIListController>();
  private sourceScripts = new WeakMap<UIScript, string>();
  private serial = 0;
  private depth = 0;
  private ready: UIScript[] = [];
  private owned = new Set<UINodeInstance>();
  constructor(ui: ScriptRuntime) {
    this.ui = ui;
  }
  mounts() {
    return [...this.definitions.values()].map((e) => e.mount);
  }
  forNode(id: string) {
    return this.nodeOwner.get(id);
  }
  list(id: string) {
    let controller = this.lists.get(id);
    if (!controller) {
      controller = new UIListController();
      this.lists.set(id, controller);
      this.ui.tree.onRemove(id, () => {
        this.lists.delete(id);
        this.ui.tree.managed.lists.delete(id);
      });
    }
    return controller;
  }
  register(entry: Entry) {
    this.definitions.set(entry.mount.id, entry);
    const node = entry.mount.node;
    if (node) {
      const set = this.byNode.get(node) ?? new Set<Entry>();
      set.add(entry);
      this.byNode.set(node, set);
    }
  }
  forget(id: string) {
    const entry = this.definitions.get(id);
    if (entry?.mount.node) {
      const set = this.byNode.get(entry.mount.node);
      set?.delete(entry);
      if (!set?.size) this.byNode.delete(entry.mount.node);
    }
    this.definitions.delete(id);
    this.scriptNames.delete(id);
  }
  isTemplate(id: string) {
    const nodes = this.ui.tree.source.nodes;
    for (let n = nodes[id]; n?.parentId; n = nodes[n.parentId]) {
      if (template(nodes[n.parentId]) === n.id) return true;
    }
    return false;
  }
  private allocate(name: string) {
    let id: string;
    do {
      id = name + '_' + ++this.serial;
    } while (this.ui.tree.hasNode(id) || this.definitions.has(id) || this.ui.scripts.has(id));
    return id;
  }
  instantiate(source: UINode, options: InstantiateOptions = {}, row?: Row) {
    const ui = this.ui,
      tree = ui.tree;
    if (source.ui !== ui || (options.parent && options.parent.ui !== ui) || !source.isValid || this.depth >= 32)
      throw Error('实例来源无效或递归创建过深');
    const original = tree.source.nodes[source.id];
    if (!original) throw Error('缺少源节点 ' + source.id);
    const parent = options.parent === undefined ? original.parentId : (options.parent?.id ?? null);
    for (let p = parent; p; p = tree.source.nodes[p]?.parentId ?? null)
      if (p === original.id) throw Error('不能复制到自身子树');
    const ids = new Map<string, string>(),
      aliases = new Map<string, string>();
    const origin = (id: string) => this.origins.get(id) ?? id;
    const copy = (n: UiNode, parentId: string | null) => {
      const id = this.allocate(origin(n.id));
      ids.set(n.id, id);
      tree.createNode({ ...n, id, parentId });
      for (const child of n.childIds) {
        if (this.nodeOwner.get(child)?.row?.listId === n.id) continue;
        copy(tree.source.nodes[child], id);
      }
      return id;
    };
    this.depth++;
    let created: UINodeInstance | undefined;
    try {
      tree.batch(() => {
        const id = copy(original, parent);
        const instance = (created = new UINodeInstance(ui, id, origin(source.id)));
        instance.row = row;
        this.owned.add(instance);
        tree.onRemove(id, () => {
          this.owned.delete(instance);
          instance.release();
        });
        for (const [src, dst] of ids) {
          const alias = instance.nodes.has(origin(src)) ? src : origin(src);
          this.origins.set(dst, alias);
          this.nodeOwner.set(dst, instance);
          instance.nodes.set(alias, ui.requireNode(dst));
          tree.onRemove(dst, () => {
            this.origins.delete(dst);
            this.nodeOwner.delete(dst);
            tree.managed.items.delete(dst);
          });
        }
        const sources = [...ids.keys()].flatMap((id) => [...(this.byNode.get(id) ?? [])]);
        const fresh = new Map<string, UIScript>();
        const usedNames = new Set<string>();
        for (const { mount: m } of sources) aliases.set(m.id, this.allocate(this.scriptNames.get(m.id) ?? m.id));
        const entries = sources.map(({ mount, type }) => {
          const m = structuredClone(mount);
          const originalId = m.id;
          m.node = ids.get(m.node!)!;
          m.id = aliases.get(m.id)!;
          let name = this.scriptNames.get(originalId) ?? originalId;
          if (usedNames.has(name)) name = originalId;
          usedNames.add(name);
          this.scriptNames.set(m.id, name);
          const s = ui.scripts.get(originalId);
          const initial = s ?? new type();
          if (!s) fresh.set(m.id, initial);
          for (const f of initial.members) {
            if (f.kind === 'property' && s)
              (m.properties ??= {})[f.name] = structuredClone(Reflect.get(s, f.name));
            if (f.kind !== 'node' && f.kind !== 'script') continue;
            const map = f.kind === 'node' ? ids : aliases;
            const ref = m.references?.[f.name];
            const rewrite = (v: string) => map.get(v) ?? v;
            if (ref !== undefined) m.references![f.name] = Array.isArray(ref) ? ref.map(rewrite) : rewrite(ref);
          }
          const entry = { mount: m, type };
          this.register(entry);
          tree.onRemove(m.node, () => this.forget(m.id));
          return entry;
        });
        retargetUiControls(tree.source, ids);
        remapScriptPaths(tree.source, ids, aliases);
        if (options.name !== undefined) instance.root.name = options.name;
        if (options.visible !== undefined) instance.root.visible = options.visible;
        if (options.position) instance.root.setPosition(options.position.x, options.position.y);
        const active = entries.filter((e) => !this.isTemplate(e.mount.node!));
        ui.mountCopies(active, instance, this.scriptNames, fresh);
        for (const [src, dst] of aliases) {
          const script = ui.scripts.get(dst);
          if (script) this.sourceScripts.set(script, src);
        }
        if (row) this.updateRow(instance, row, options.inputs ?? {});
        else instance.setInputs(options.inputs ?? {});
        for (const s of instance.scripts.values()) {
          ui.startCopy(s);
          this.ready.push(s);
        }
      });
    } catch (error) {
      created?.destroy();
      throw error;
    } finally {
      this.depth--;
    }
    if (!row && !this.depth) ui.flush();
    return created!;
  }

  private updateRow(i: UINodeInstance, row: Row, values: UiValues) {
    i.row = row;
    const tree = this.ui.tree;
    for (const [sourceId, node] of i.nodes) tree.managed.items.set(node.id, { ...row, sourceId });
    const mapping = tree.source.nodes[row.listId].props.listInputs as Record<string, string> | undefined;
    for (const [name, s] of i.scripts) {
      for (const f of s.members) {
        if (f.kind !== 'input') continue;
        const path =
          mapping?.[(this.sourceScripts.get(s) ?? name) + '.' + f.name] ??
          ({ item: '$item', index: '$index', key: '$key' } as Record<string, string>)[f.name];
        if (!path) continue;
        if (typeof path !== 'string') {
          this.ui.log('错误', s.id, '无效条目输入 ' + f.name);
          continue;
        }
        const value = path.startsWith('$') ? local(path, { ...row, sourceId: i.sourceId }) : lookup(values, path);
        Reflect.set(s, f.name, value);
      }
    }
  }
  sync(values: UiValues, emit: (s: UIScript) => void) {
    const tree = this.ui.tree;
    const visit = (id: string) => {
      const n = tree.source.nodes[id];
      if (!n) return;
      const source = template(n);
      if (tree.managed.lists.has(id) && !source) {
        this.list(id).commit([]);
        tree.managed.lists.delete(id);
      }
      if (source) {
        tree.managed.lists.add(id);
        const controller = this.list(id);
        const path = String(n.props.listSource);
        const data = listData(
          path.startsWith('$') ? local(path, tree.managed.items.get(id)) : lookup(values, path),
          n,
          tree.preview,
        );
        const seen = new Set<Key>(),
          next: UINodeInstance[] = [];
        if (data != null && !Array.isArray(data)) this.ui.log('警告', id, '列表数据必须是数组');
        if (Array.isArray(data))
          data.forEach((item, index) => {
            const key = lookup(item, String(n.props.listKey || 'id'));
            if (
              (typeof key !== 'string' && typeof key !== 'number') ||
              key === '' ||
              (typeof key === 'number' && !Number.isFinite(key)) ||
              seen.has(key)
            ) {
              this.ui.log('警告', id, '重复条目键或缺少有效键，跳过第 ' + (index + 1) + ' 项');
              return;
            }
            seen.add(key);
            const row = { listId: id, key, item, index };
            let instance = controller.getByKey(key);
            try {
              if (!instance?.isValid || instance.sourceId !== (this.origins.get(source) ?? source)) {
                instance = this.instantiate(
                  this.ui.requireNode(source),
                  { parent: this.ui.requireNode(id), inputs: values },
                  row,
                );
              } else this.updateRow(instance, row, values);
              next.push(instance);
              for (const s of instance.scripts.values()) emit(s);
            } catch (e) {
              this.ui.log('错误', id, String(e));
            }
          });
        controller.commit(next);
        const start = n.childIds.indexOf(source) + 1;
        next.forEach((inst, k) => {
          if (tree.source.nodes[id].childIds[start + k] !== inst.id) tree.setSiblingIndex(inst.id, start + k);
        });
      }
      for (const child of tree.source.nodes[id]?.childIds ?? []) if (child !== source) visit(child);
    };
    for (const root of tree.source.rootIds) visit(root);
  }
  finish() {
    for (const s of this.ready.splice(0)) if (s.isValid) this.ui.readyCopy(s);
  }
  dispose() {
    for (const i of [...this.owned].reverse()) i.release();
    this.origins.clear();
    this.scriptNames.clear();
    this.byNode.clear();
    this.ready = [];
    this.owned.clear();
    this.nodeOwner.clear();
    this.definitions.clear();
    this.lists.clear();
  }
}
