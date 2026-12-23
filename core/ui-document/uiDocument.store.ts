import { cloneUiDocument } from './uiDocument.ts';
import type { UiDocument, UiNode } from './uiDocument.types.ts';

export type UiDocumentStoreEvent = { source: 'execute' | 'undo' | 'redo' | 'saved' | 'rollback'; label?: string };
type Listener = (event: UiDocumentStoreEvent) => void;
type Snapshot = {
  document: UiDocument;
  stateId: number;
  label: string;
  pair?: { store: UiDocumentStore; before: number; after: number };
};

export class UiDocumentStore {
  #document: UiDocument;
  #stateId = 0;
  #label = '初始状态';
  #pair?: Snapshot['pair'];
  #saved?: UiDocument;
  #pins = new Map<string, UiDocument>();
  #lastEdit = 0;
  #focus?: Element | null;
  get checkpoints() {
    return [...this.#pins.keys()];
  }
  pin(name: string) {
    this.#pins.set(name, cloneUiDocument(this.#document));
    this.#emit({ source: 'saved' });
  }
  get hasSaved() {
    return !!this.#saved;
  }
  restore(name?: string) {
    const doc = name ? this.#pins.get(name) : this.#saved;
    if (!doc) return;
    this.mutate('恢复 ' + (name || '保存版本'), (d) => {
      for (const k of Object.keys(d)) Reflect.deleteProperty(d, k);
      Object.assign(d, cloneUiDocument(doc));
    });
    if (!name) this.markSaved();
  }
  get timeline() {
    const states = [
      ...this.#undo,
      { document: this.#document, stateId: this.#stateId, label: this.#label },
      ...this.#redo.slice().reverse(),
    ];
    return states.map(({ stateId, label, document }, i) => {
      const prev = states[i - 1]?.document.nodes,
        ids = prev
          ? [...new Set([...Object.keys(prev), ...Object.keys(document.nodes)])].filter(
              (id) => JSON.stringify(prev[id]) !== JSON.stringify(document.nodes[id]),
            )
          : [];
      return { stateId, label, current: stateId === this.#stateId, saved: stateId === this.#savedStateId, ids };
    });
  }
  goTo(id: number) {
    if (this.inTransaction) return;
    const back = this.#undo.some((s) => s.stateId === id);
    if (!back && !this.#redo.some((s) => s.stateId === id)) return;
    while (this.#stateId !== id && (back ? this.undo() : this.redo())) {
      /* advance one recorded edit */
    }
  }
  linkMove(other: UiDocumentStore) {
    this.#pair = { store: other, before: other.#undo.at(-1)!.stateId, after: other.#stateId };
    other.#pair = { store: this, before: this.#undo.at(-1)!.stateId, after: this.#stateId };
  }
  get blockedUndo() {
    return !!this.#pair && (this.#pair.store.inTransaction || this.#pair.store.#stateId !== this.#pair.after);
  }
  get blockedRedo() {
    const pair = this.#redo.at(-1)?.pair;
    return (
      !!pair &&
      (pair.store.inTransaction ||
        pair.store.#stateId !== pair.before ||
        pair.store.#redo.at(-1)?.stateId !== pair.after)
    );
  }

  #nextStateId = 1;
  #savedStateId = 0;
  #undo: Snapshot[] = [];
  #redo: Snapshot[] = [];
  #listeners = new Set<Listener>();
  #transaction?: { label: string; before: Snapshot; changed: boolean };

  constructor(document: UiDocument, saved = true) {
    if (!saved) this.#savedStateId = -1;
    this.#document = cloneUiDocument(document);
    if (saved) this.#saved = cloneUiDocument(document);
  }
  get dirty(): boolean {
    return this.#stateId !== this.#savedStateId;
  }
  get canUndo(): boolean {
    return this.#undo.length > 0 && !this.blockedUndo;
  }
  get canRedo(): boolean {
    return this.#redo.length > 0 && !this.blockedRedo;
  }
  get inTransaction(): boolean {
    return Boolean(this.#transaction);
  }
  getDocument(): UiDocument {
    return this.#document;
  }
  subscribe(listener: Listener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
  #emit(event: UiDocumentStoreEvent): void {
    this.#listeners.forEach((listener) => listener(event));
  }
  #snapshot(): Snapshot {
    return { document: cloneUiDocument(this.#document), stateId: this.#stateId, label: this.#label, pair: this.#pair };
  }

  mutate(label: string, mutation: (draft: UiDocument) => void): void {
    const before = this.#snapshot();
    const draft = cloneUiDocument(this.#document);
    mutation(draft);
    const now = Date.now();
    const editing = typeof document !== 'undefined' && document.activeElement?.matches('input,textarea');
    const merge =
      editing &&
      this.#focus === document.activeElement &&
      this.#label === label &&
      now - this.#lastEdit < 650 &&
      this.dirty &&
      !this.#redo.length &&
      !this.#pair &&
      this.#undo.length;
    this.#focus = editing ? document.activeElement : null;
    this.#lastEdit = editing ? now : 0;
    this.#label = this.#transaction?.label ?? label;
    this.#pair = undefined;
    this.#document = cloneUiDocument(draft);
    this.#stateId = this.#nextStateId++;
    if (this.#transaction) this.#transaction.changed = true;
    else {
      if (!merge) this.#undo.push(before);
      this.#redo = [];
    }
    this.#emit({ source: 'execute', label });
  }

  updateNode(nodeId: string, label: string, mutation: (node: UiNode) => void): void {
    this.mutate(label, (draft) => {
      const node = draft.nodes[nodeId];
      if (!node) throw new Error(`UI 节点不存在：${nodeId}`);
      mutation(node);
    });
  }

  addNode(node: UiNode): void {
    this.mutate('添加 UI 节点', (draft) => {
      if (draft.nodes[node.id]) throw new Error(`UI 节点已经存在：${node.id}`);
      draft.nodes[node.id] = structuredClone(node);
      if (node.parentId) {
        const parent = draft.nodes[node.parentId];
        if (!parent) throw new Error(`父节点不存在：${node.parentId}`);
        parent.childIds.push(node.id);
      } else draft.rootIds.push(node.id);
    });
  }

  removeNode(nodeId: string): void {
    this.mutate('删除 UI 节点', (draft) => {
      const remove = (id: string) => {
        const node = draft.nodes[id];
        if (!node) return;
        node.childIds.forEach(remove);
        delete draft.nodes[id];
      };
      const node = draft.nodes[nodeId];
      if (!node) return;
      if (node.parentId) {
        const parent = draft.nodes[node.parentId];
        if (parent) parent.childIds = parent.childIds.filter((id) => id !== nodeId);
      } else draft.rootIds = draft.rootIds.filter((id) => id !== nodeId);
      remove(nodeId);
    });
  }

  beginTransaction(label: string): void {
    if (this.#transaction) throw new Error('已有 UI 文档事务正在进行。');
    this.#transaction = { label, before: this.#snapshot(), changed: false };
  }
  commitTransaction(): boolean {
    const transaction = this.#transaction;
    if (!transaction) return false;
    this.#transaction = undefined;
    if (!transaction.changed) return false;
    this.#undo.push(transaction.before);
    this.#redo = [];
    this.#emit({ source: 'execute', label: this.#label });
    return true;
  }
  rollbackTransaction(): boolean {
    const transaction = this.#transaction;
    if (!transaction) return false;
    this.#transaction = undefined;
    this.#pair = transaction.before.pair;
    this.#label = transaction.before.label;
    this.#document = transaction.before.document;
    this.#stateId = transaction.before.stateId;
    this.#emit({ source: 'rollback', label: transaction.label });
    return true;
  }
  undo(linked = false): boolean {
    if (!linked && this.blockedUndo) return false;
    if (this.#transaction) throw new Error('事务进行中不能撤销。');
    const previous = this.#undo.pop();
    if (!previous) return false;
    this.#redo.push(this.#snapshot());
    if (!linked) this.#pair?.store.undo(true);
    this.#pair = previous.pair;
    this.#label = previous.label;
    this.#lastEdit = 0;
    this.#document = previous.document;
    this.#stateId = previous.stateId;
    this.#emit({ source: 'undo' });
    return true;
  }
  redo(linked = false): boolean {
    if (!linked && this.blockedRedo) return false;
    if (this.#transaction) throw new Error('事务进行中不能重做。');
    const next = this.#redo.pop();
    if (!next) return false;
    this.#undo.push(this.#snapshot());
    if (!linked) next.pair?.store.redo(true);
    this.#pair = next.pair;
    this.#label = next.label;
    this.#lastEdit = 0;
    this.#document = next.document;
    this.#stateId = next.stateId;
    this.#emit({ source: 'redo' });
    return true;
  }
  markSaved(): void {
    this.#saved = cloneUiDocument(this.#document);
    this.#savedStateId = this.#stateId;
    this.#emit({ source: 'saved' });
  }
}
