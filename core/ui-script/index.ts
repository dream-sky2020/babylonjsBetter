import type { UINodeInstance } from './instances.ts';
export { UIRefMap, UIRefList, UINodeInstance, UIListController } from './instances.ts';
export type { InstantiateOptions } from './instances.ts';
import type { ScriptRuntime } from './runtime.ts';
import type { UiValues, UiItemScope } from '../ui-document/uiRuntimeView.ts';
import type { UiDocument } from '../ui-document/uiDocument.types.ts';

export type Mount = {
  id: string;
  source: string;
  node?: string;
  enabled?: boolean;
  preview?: boolean;
  properties?: UiValues;
  references?: Record<string, string | string[]>;
};
export function mounts(doc: UiDocument): Mount[] {
  const list = doc.metadata?.scripts;
  return Array.isArray(list)
    ? list.filter((m) => m && typeof m.id === 'string' && typeof m.source === 'string')
    : [];
}
type Options = {
  alias?: string;
  label?: string;
  optional?: boolean;
  min?: number;
  max?: number;
  step?: number;
  description?: string;
};
export type Member = Options & { name: string; kind: string; watch?: string };
function decorate(kind: string, options: Options = {}, watch?: string) {
  return (_: unknown, context: ClassMemberDecoratorContext) => {
    if (context.private || context.static) throw Error('脚本装饰器仅用于公开实例成员');
    context.addInitializer(function () {
      const script = this as UIScript;
      script.members.push({ ...options, name: String(context.name), kind, watch });
    });
  };
}
export const Input = (o?: Options) => decorate('input', o);
export const Property = (o?: Options) => decorate('property', o);
export const State = (o?: Options) => decorate('state', o);
export const NodeRef = (o?: Options) => decorate('node', o);
export const ScriptRef = (o?: Options) => decorate('script', o);
export const Action = (o?: Options) => decorate('action', o);
export const Expose = (o?: Options) => decorate('expose', o);
export const Computed = (o?: Options) => decorate('computed', o);
export const UIEvent = (o?: Options) => decorate('event', o);
export const Watch = (field: string) => decorate('watch', {}, field);
export const ExecuteInEditMode = () => (ctor: typeof UIScript) => {
  ctor.editMode = true;
};
export class UIEmitter<T = void> {
  private listeners = new Set<(v: T) => void>();
  on(fn: (v: T) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  emit(value: T) {
    this.listeners.forEach((fn) => fn(value));
  }
  clear() {
    this.listeners.clear();
  }
}
export type ScriptClass<T extends UIScript = UIScript> = new () => T;
export class UIScript {
  static editMode = false;
  // Method decorator initializers can run before subclass field initializers.
  members: Member[] = [];
  ui!: ScriptRuntime;
  node!: UINode;
  id!: string;
  get time() {
    return this.ui.time;
  }
  instance?: UINodeInstance;
  get isValid() {
    return !!this.ui && !this.ui.closed && this.ui.scripts.get(this.id) === this;
  }
  onDispose(fn: () => void) {
    return this.ui.onDispose(this, fn);
  }
  localBindings?(): UiValues;
  bindings?(): UiValues;
  onAction?(path: string, value?: string, item?: UiItemScope): boolean;
  onItemFocus?(item?: UiItemScope): void;
  onMount?(): void;
  onReady?(): void;
  onShow?(): void;
  onHide?(): void;
  onUpdate?(seconds: number): void;
  onDestroy?(): void;
  warn(message: string) {
    this.ui.log('警告', this.id, message);
  }
  schedule(seconds: number, fn: () => void) {
    return this.ui.timer(this, seconds, fn, false);
  }
  repeat(seconds: number, fn: () => void) {
    return this.ui.timer(this, seconds, fn, true);
  }
  wait(seconds: number) {
    return new Promise<void>((resolve) => this.schedule(seconds, resolve));
  }
}
export class UIPreviewScript<T extends UIScript = UIScript> extends UIScript {
  get target() {
    return this.ui.controller as T;
  }
  provideInputs(values: UiValues) {
    this.ui.setInputs(values);
  }
  status?: string;
  resetLabel?: string;
  onPrepare?(): void;
}
export class UINode {
  readonly ui: ScriptRuntime;
  readonly id: string;
  readonly owner: string;
  constructor(ui: ScriptRuntime, id: string, owner = '外部') {
    this.ui = ui;
    this.id = id;
    this.owner = owner;
  }
  get isValid() {
    return !this.ui.closed && this.ui.tree.hasNode(this.id);
  }
  get data() {
    const n = this.ui.tree.getNode(this.id);
    if (!n) throw Error('节点已销毁 ' + this.id);
    return n;
  }
  onDispose(fn: () => void) {
    return this.ui.watchNode(this.id, fn);
  }
  get list() {
    return this.ui.instances.list(this.id);
  }
  get instance() {
    return this.ui.instances.forNode(this.id);
  }
  get children(): UINode[] {
    return this.data.childIds.map((id) => this.ui.requireNode(id, this.owner));
  }
  get parent(): UINode | undefined {
    const p = this.data.parentId;
    return p ? this.ui.requireNode(p, this.owner) : undefined;
  }
  find(path: string): UINode | undefined {
    return path
      .split('/')
      .reduce<UINode | undefined>((n, key) => n?.children.find((c) => c.id === key || c.name === key), this);
  }
  set(field: string, value: unknown, slot = field) {
    this.ui.write(this, field, value, slot);
  }
  get name() {
    return this.data.name;
  }
  set name(v: string) {
    this.set('name', v);
  }
  get visible() {
    return this.data.visible;
  }
  set visible(v: boolean) {
    this.set('visible', v);
  }
  get enabled() {
    return this.data.props.interactable !== false;
  }
  set enabled(v: boolean) {
    this.set('interactable', v, 'enabled');
  }
  get opacity() {
    return this.data.opacity;
  }
  set opacity(v: number) {
    this.set('opacity', v);
  }
  get text() {
    return String(this.ui.read(this, 'content', 'text') ?? '');
  }
  set text(v: string) {
    this.set('content', v, 'text');
  }
  get source() {
    return String(this.ui.read(this, 'src', 'src') ?? '');
  }
  set source(v: string) {
    this.set('src', v);
  }
  get value() {
    return Number(this.ui.read(this, 'value', 'value'));
  }
  set value(v: number) {
    this.set('value', v);
  }
  get max() {
    return Number(this.ui.read(this, 'maximum', 'maximum'));
  }
  set max(v: number) {
    this.set('maximum', v);
  }
  get color() {
    return String(this.data.props.textColor);
  }
  set color(v: string) {
    this.set('textColor', v);
  }
  get fontSize() {
    return Number(this.data.props.fontSize);
  }
  set fontSize(v: number) {
    this.set('fontSize', v);
  }
  setPosition(x: number, y: number) {
    const l = this.data.layout;
    this.ui.tree.setLayout(this.id, l.mode === 'absolute' ? { ...l, x, y } : { ...l, anchoredPosition: { x, y } });
  }
  setSize(width: number, height: number) {
    this.ui.tree.resize(this.id, width, height);
  }
  setScale(scale: number) {
    this.ui.tree.setProps(this.id, { uiScaleX: scale, uiScaleY: scale });
  }
  setParent(parent: UINode | null) {
    this.ui.tree.setParent(this.id, parent?.id ?? null);
  }
  setSiblingIndex(index: number) {
    this.ui.tree.setSiblingIndex(this.id, index);
  }
  bringToFront() {
    this.setSiblingIndex(this.ui.tree.getChildren(this.data.parentId).length - 1);
  }
  createChild(type: string, props: UiValues = {}) {
    return this.ui.createNode(type, props, this.id, this.owner);
  }
  destroy() {
    this.ui.tree.removeNode(this.id);
  }
  clearChildren() {
    this.ui.tree.clearChildren(this.id);
  }
  bind(slot: string, source: string) {
    this.ui.tree.setBinding(this.id, slot, source);
  }
  unbind(slot: string) {
    this.ui.tree.setBinding(this.id, slot);
  }
  getScript<T extends UIScript>(type: ScriptClass<T>) {
    return this.ui.getScript(type, this.id);
  }
  addScript<T extends UIScript>(type: ScriptClass<T>, properties: UiValues = {}) {
    return this.ui.addScript(this.id, type, properties);
  }
  removeScript(type: ScriptClass) {
    const s = this.getScript(type);
    if (s) this.ui.remove(s);
  }
  onClick(fn: () => void) {
    return this.ui.listen(this, 'click', fn);
  }
  onPointerEnter(fn: () => void) {
    return this.ui.listen(this, 'pointerover', fn);
  }
  onPointerLeave(fn: () => void) {
    return this.ui.listen(this, 'pointerout', fn);
  }
}
export type UIText = UINode;
export type UIImage = UINode;
export type UIButton = UINode;
export type UIProgressBar = UINode;
export type UIContainer = UINode;
