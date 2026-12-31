import { UIScript, Input, State, ScriptRef, Action } from '@/core/ui-script';
import type Dynamic from './Dynamic.ts';

/** 每格独立统计点击次数。排序、更新数量时保留，删除后释放。 */
export default class InventorySlot extends UIScript {
  @Input() entry!: { id: string; count: number };
  @ScriptRef() owner!: Dynamic;
  @State() clicks = 0;
  @Action() use() {
    const scope = this.ui.tree.getSnapshot().items.get(this.node.id);
    if (!scope || this.entry.count <= 0) return;
    this.clicks++;
    this.owner.onAction('demo:use', undefined, scope);
  }
}
