import { UIScript, UINode, UIPreviewScript, UIEmitter, type Mount, type ScriptClass } from './index.ts';
import type { UiRuntimeTree } from '../ui-document/uiRuntimeTree.ts';
import { lookup, type UiItemScope, type UiValues } from '../ui-document/uiRuntimeView.ts';

function describe(v: unknown) {
  if (Array.isArray(v)) return 'Array(' + v.length + ')';
  if (typeof v === 'function') return 'ƒ ' + v.name;
  return v && typeof v === 'object' ? '[对象]' : String(v);
}
export type Entry = { mount: Mount; type: ScriptClass };
type Level = '错误' | '警告' | '跟踪';
export type Diagnostic = { level: Level; id: string; message: string; time: number };
export const fields = (s: UIScript) => s as unknown as UiValues;
export class ScriptRuntime {
  readonly tree: UiRuntimeTree;
  readonly scripts = new Map<string, UIScript>();
  readonly records: Diagnostic[] = [];
  readonly time = { elapsed: 0, frameCount: 0, deltaTime: 0, scale: 1 };
  paused = false;
  closed = false;
  tracing = false;
  private visible = false;
  private pending = false;
  private initializing = true;
  private processing = false;
  private notifying = new Set<string>();
  private dirtyPasses = 0;
  private evaluating = new Set<string>();
  private cache = new Map<unknown, unknown>();
  oncePerRefresh<T>(key: unknown, compute: () => T): T {
    if (!this.processing) return compute();
    if (!this.cache.has(key)) this.cache.set(key, compute());
    return this.cache.get(key) as T;
  }
  private values: UiValues;
  /** Inputs supplied through the original flat overlay API, before script outputs are merged. */
  get context(): Readonly<UiValues> {
    return this.values;
  }
  preview = false;
  hostAction?: (action: string, value?: string, item?: UiItemScope) => unknown;
  send(action: string, value?: string, item?: UiItemScope) {
    if (this.preview || this.closed) return;
    return this.safe('宿主', () => this.hostAction?.(action, value, item));
  }
  private cleanup = new Map<UIScript, Set<() => void>>();
  private timers = new Set<(dt: number) => void>();
  private writers = new Map<string, string>();
  private events = new Map<string, Set<() => void>>();
  private disposeFrame?: () => void;
  private report?: (d: Diagnostic) => void;
  private serial = 0;

  constructor(tree: UiRuntimeTree, report?: (d: Diagnostic) => void) {
    this.tree = tree;
    this.report = report;
    this.values = tree.getSnapshot().values;
  }
  get controller() {
    return [...this.scripts.values()].find((s) => !(s instanceof UIPreviewScript));
  }
  log(level: Level, id: string, message: string) {
    if (level === '跟踪' && !this.tracing) return;
    const d = { level, id, message, time: this.time.elapsed };
    this.records.unshift(d);
    this.records.length = Math.min(150, this.records.length);
    this.report?.(d);
  }
  private safe(id: string, fn: () => unknown) {
    try {
      const result = fn();
      if (result instanceof Promise) result.catch((e) => this.log('错误', id, String(e.stack || e)));
      return result;
    } catch (e) {
      this.log('错误', id, String(e instanceof Error ? e.stack : e));
    }
  }
  private invoke(s: UIScript, name: string, ...args: unknown[]) {
    const fn = fields(s)[name];
    if (typeof fn === 'function') return this.safe(s.id, () => fn.apply(s, args));
  }
  private lifecycle(method: string) {
    for (const s of [...this.scripts.values()]) this.invoke(s, method);
  }
  private create({ mount: m, type }: Entry) {
    if (!m.id || this.scripts.has(m.id)) throw Error('脚本 ID 重复或为空 ' + m.id);
    const s = new type();
    s.ui = this;
    s.id = m.id;
    const node = m.node ?? this.tree.getSnapshot().document.rootIds[0];
    if (node) s.node = this.requireNode(node, s.id);
    this.scripts.set(m.id, s);
    const cleanup = new Set<() => void>();
    this.cleanup.set(s, cleanup);
    if (m.node) cleanup.add(this.tree.onRemove(m.node, () => this.remove(s)));
    for (const f of s.members) {
      const key = f.name,
        obj = fields(s);
      if (f.kind === 'event') {
        const emitter = obj[key];
        if (emitter instanceof UIEmitter) {
          emitter.on((value) => this.log('跟踪', s.id, '事件 ' + key + ' → ' + describe(value)));
          cleanup.add(() => emitter.clear());
        }
      }
      if (f.kind === 'computed') {
        const getter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(s), key)?.get;
        if (getter)
          Object.defineProperty(s, key, {
            configurable: true,
            get: () => {
              const path = s.id + '.' + key;
              if (this.evaluating.has(path)) throw Error('循环绑定 ' + path);
              this.evaluating.add(path);
              try {
                return getter.call(s);
              } finally {
                this.evaluating.delete(path);
              }
            },
          });
      }
      if (!['input', 'state', 'property'].includes(f.kind)) continue;
      let value =
        f.kind === 'property' && Object.hasOwn(m.properties ?? {}, key)
          ? structuredClone(m.properties![key])
          : obj[key];
      Object.defineProperty(s, key, {
        enumerable: true,
        configurable: true,
        get: () => value,
        set: (next) => {
          if (Object.is(next, value)) return;
          if (this.evaluating.size) throw Error('计算属性不能循环修改状态 ' + key);
          const prev = value;
          value = next;
          if (!this.scripts.has(s.id)) return;
          this.log('跟踪', s.id, key + ' → ' + describe(next));
          if (!this.initializing) {
            const path = s.id + '.' + key;
            if (this.notifying.has(path)) return this.log('错误', s.id, '循环监听 ' + key);
            this.notifying.add(path);
            try {
              for (const w of s.members) if (w.watch === key) this.invoke(s, w.name, next, prev);
            } finally {
              this.notifying.delete(path);
            }
          }
          this.invalidate();
        },
      });
    }
    return s;
  }
  mount(entries: Entry[], inputs: UiValues = {}) {
    for (const entry of entries) this.safe(entry.mount.id, () => this.create(entry));
    for (const { mount: m } of entries) {
      const s = this.scripts.get(m.id);
      if (!s) continue;
      for (const f of s.members) {
        if (f.kind !== 'node' && f.kind !== 'script') continue;
        const ref = m.references?.[f.name];
        const resolve = (id: string) => (f.kind === 'node' ? this.findNode(id, s.id) : this.scripts.get(id));
        const v = Array.isArray(ref) ? ref.map(resolve) : ref ? resolve(ref) : undefined;
        if ((!v || (Array.isArray(v) && v.some((x) => !x))) && !f.optional)
          this.log('错误', s.id, '缺少引用 ' + f.name);
        if (v) fields(s)[f.name] = v;
      }
    }
    this.setInputs(inputs);
    for (const s of this.scripts.values()) if (s instanceof UIPreviewScript) this.invoke(s, 'onPrepare');
    for (const s of this.scripts.values())
      for (const f of s.members)
        if (f.kind === 'input' && !f.optional && fields(s)[f.name] === undefined)
          this.log('警告', s.id, '未提供输入 ' + f.name);
    this.lifecycle('onMount');
    this.initializing = false;
    this.flush();
    this.lifecycle('onReady');
    this.show();
  }
  setInputs(inputs: UiValues, id?: string) {
    for (const s of this.scripts.values())
      if (!id || s.id === id)
        for (const f of s.members)
          if (f.kind === 'input' && Object.hasOwn(inputs, f.name)) fields(s)[f.name] = inputs[f.name];
    this.invalidate();
  }
  update(values: UiValues) {
    this.values = values;
    this.flush();
  }
  private invalidate() {
    if (this.initializing || this.pending || this.closed) return;
    if (this.processing && ++this.dirtyPasses > 12) {
      this.log('错误', '绑定', '连续求值仍在修改状态，已暂停自动刷新');
      return;
    }
    if (!this.processing) this.dirtyPasses = 0;
    this.pending = true;
    queueMicrotask(() => {
      if (this.pending && !this.closed) this.flush();
    });
  }
  flush() {
    if (this.closed || this.processing) return;
    this.pending = false;
    this.processing = true;
    try {
      const values = { ...this.values };
      for (const s of this.scripts.values()) if (s.bindings) Object.assign(values, this.invoke(s, 'bindings'));
      for (const s of this.scripts.values())
        for (const f of s.members) {
          if (!['computed', 'input', 'state', 'property'].includes(f.kind)) continue;
          const key = s.id + '.' + f.name;
          const value = this.safe(s.id, () => fields(s)[f.name]);
          if (typeof value !== 'function') values[key] = value;
          if (this.tracing && f.kind === 'computed' && !Object.is(this.tree.getSnapshot().values[key], value))
            this.log('跟踪', s.id, '计算 ' + key + ' → ' + describe(value));
        }
      this.tree.update(values);
    } catch (error) {
      this.log('错误', '绑定', String(error));
    } finally {
      this.processing = false;
      this.cache.clear();
    }
  }
  call(path: string, ...args: unknown[]) {
    const [s, name] = this.method(path, 'expose');
    return this.invoke(s, name, ...args);
  }
  on<T>(path: string, fn: (value: T) => void) {
    const [s, name] = this.method(path, 'event');
    return (fields(s)[name] as UIEmitter<T>).on(fn);
  }
  private method(path: string, kind: string): [UIScript, string] {
    const i = path.indexOf('.'),
      s = i < 0 ? this.controller : this.scripts.get(path.slice(0, i)),
      name = path.slice(i + 1);
    if (!s?.members.some((f) => f.kind === kind && f.name === name)) throw Error('未声明接口 ' + path);
    return [s, name];
  }
  action(path: string, value?: string, item?: UiItemScope) {
    if (this.paused) return true;
    const i = path.indexOf('.'),
      s = this.scripts.get(path.slice(0, i)),
      name = path.slice(i + 1);
    const handler = s?.members.find((f) => f.kind === 'action' && (f.alias ?? f.name) === name);
    if (!s || !handler) {
      for (const script of this.scripts.values())
        if (script.onAction && this.invoke(script, 'onAction', path, value, item)) return true;
      return false;
    }
    this.log('跟踪', s.id, '执行 ' + name);
    this.invoke(s, handler.name, item?.key ?? value, item);
    return true;
  }
  focus(item?: UiItemScope) {
    if (!this.paused)
      for (const script of this.scripts.values()) if (script.onItemFocus) this.invoke(script, 'onItemFocus', item);
  }
  run(id: string, name: string, args: unknown[]) {
    const s = this.scripts.get(id);
    if (s?.members.some((f) => f.name === name && ['action', 'expose'].includes(f.kind)))
      return this.invoke(s, name, ...args);
  }
  findNode(id: string, owner?: string): UINode | undefined {
    return this.tree.hasNode(id) ? new UINode(this, id, owner) : undefined;
  }
  requireNode(id: string, owner?: string): UINode {
    const node = this.findNode(id, owner);
    if (!node) throw Error('找不到节点 ' + id);
    return node;
  }
  createNode(type: string, props: UiValues = {}, parentId: string | null = null, owner?: string) {
    let id: string;
    do {
      id = 'dynamic-' + ++this.serial;
    } while (this.tree.hasNode(id));
    this.tree.createNode({ id, type, parentId, name: String(props.name ?? id), props });
    this.log('跟踪', owner ?? '外部', '创建 ' + id);
    return this.requireNode(id, owner);
  }
  getScript<T extends UIScript>(type: ScriptClass<T>, node?: string) {
    return [...this.scripts.values()].find((s): s is T => s instanceof type && (!node || s.node?.id === node));
  }
  addScript<T extends UIScript>(node: string, type: ScriptClass<T>, properties: UiValues) {
    const s = this.create({ type, mount: { node, id: 'script-' + ++this.serial, source: type.name, properties } });
    this.invoke(s, 'onMount');
    this.flush();
    this.invoke(s, 'onReady');
    if (this.visible) this.invoke(s, 'onShow');
    return s as T;
  }
  read(node: UINode, field: string, slot: string) {
    const n = node.data,
      b = n.bindings?.[slot];
    return (b ? (lookup(this.tree.getSnapshot().values, b.source) ?? b.fallback) : undefined) ?? n.props[field];
  }
  write(node: UINode, field: string, value: unknown, slot: string) {
    const key = node.id + '.' + field,
      prev = this.writers.get(key);
    if (prev && prev !== node.owner) this.log('警告', node.owner, key + ' 同帧写入 ' + prev);
    this.writers.set(key, node.owner);
    const binding = this.tree.writeField(
      node.id,
      field,
      value,
      node.data.bindings?.['prop:' + field] ? 'prop:' + field : slot,
    );
    if (binding) this.log('警告', node.owner, key + ' 已绑定 ' + binding.source + '，数据变化后恢复');
    this.log('跟踪', node.owner, key + ' → ' + describe(value));
  }
  listen(node: UINode, event: string, fn: () => void) {
    const key = event + ':' + node.id,
      list = this.events.get(key) ?? new Set();
    this.events.set(key, list);
    const wrapped = () => {
      this.safe(node.owner, fn);
    };
    list.add(wrapped);
    const off = () => {
      list.delete(wrapped);
      if (!list.size) this.events.delete(key);
    };
    const unwatch = this.tree.onRemove(node.id, off);
    const stop = () => {
      off();
      unwatch();
    };
    const s = this.scripts.get(node.owner);
    if (s) this.cleanup.get(s)?.add(stop);
    return stop;
  }
  connect(surface: HTMLElement) {
    const abort = new AbortController();
    for (const name of ['click', 'pointerover', 'pointerout', 'keydown', 'pointerdown'])
      surface.addEventListener(
        name,
        (e) => {
          if (this.paused) {
            e.preventDefault();
            e.stopImmediatePropagation();
            return;
          }
          const node = (e.target as Element).closest<HTMLElement>('[data-ui-node]');
          if (node && e instanceof MouseEvent && e.relatedTarget instanceof Node && node.contains(e.relatedTarget))
            return;
          if (node) this.events.get(name + ':' + node.dataset.uiNode)?.forEach((fn) => fn());
        },
        { signal: abort.signal, capture: true },
      );
    if ([...this.scripts.values()].some((s) => s.onItemFocus)) {
      const scope = (el: EventTarget | null) => {
        const id =
          el instanceof Element && surface.contains(el)
            ? el.closest<HTMLElement>('[data-ui-node]')?.dataset.uiNode
            : null;
        return id ? this.tree.getSnapshot().items.get(id) : undefined;
      };
      for (const event of ['pointerover', 'focusin', 'pointerout', 'focusout'])
        surface.addEventListener(
          event,
          (e) => {
            if (event.endsWith('out')) {
              if (!scope((e as FocusEvent).relatedTarget))
                this.focus(event === 'pointerout' ? scope(surface.ownerDocument.activeElement) : undefined);
            } else this.focus(scope(e.target));
          },
          { signal: abort.signal },
        );
    }
    let last = performance.now(),
      frame = 0;
    const loop = (now: number) => {
      if (!this.paused && this.visible) this.step(Math.min(0.1, (now - last) / 1000) * this.time.scale);
      last = now;
      if (!this.closed) frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    this.disposeFrame = () => {
      abort.abort();
      cancelAnimationFrame(frame);
    };
  }
  timer(s: UIScript, seconds: number, fn: () => void, repeat: boolean) {
    let remaining = seconds;
    const cancel = () => {
      this.timers.delete(tick);
      this.cleanup.get(s)?.delete(cancel);
    };
    const tick = (dt: number) => {
      remaining -= dt;
      if (remaining > 0) return;
      if (repeat) remaining += seconds;
      else cancel();
      this.safe(s.id, fn);
    };
    this.timers.add(tick);
    this.cleanup.get(s)?.add(cancel);
    return cancel;
  }
  step(dt = 1 / 60) {
    this.time.frameCount++;
    this.time.elapsed += dt;
    this.time.deltaTime = dt;
    this.writers.clear();
    for (const tick of [...this.timers]) tick(dt);
    for (const s of this.scripts.values()) if (s.onUpdate) this.invoke(s, 'onUpdate', dt);
    if (this.pending) this.flush();
  }
  show() {
    if (!this.visible) {
      this.visible = true;
      this.lifecycle('onShow');
    }
  }
  hide() {
    if (this.visible) {
      this.visible = false;
      this.lifecycle('onHide');
    }
  }
  remove(s: UIScript) {
    if (!this.scripts.delete(s.id)) return;
    this.invoke(s, 'onDestroy');
    this.cleanup.get(s)?.forEach((fn) => fn());
    this.cleanup.delete(s);
    this.invalidate();
  }
  dispose() {
    this.hide();
    this.closed = true;
    this.hostAction = undefined;
    this.disposeFrame?.();
    for (const s of [...this.scripts.values()].reverse()) this.remove(s);
    this.timers.clear();
    this.events.clear();
  }
}
