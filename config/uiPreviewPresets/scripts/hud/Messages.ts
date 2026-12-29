import { UIScript, Input, Action, Expose } from '@/core/ui-script';
import { textRows } from '../shared/fields.logic.ts';
export default class Messages extends UIScript {
  @Input({ optional: true }) rows?: { id: string; text: string }[];
  private serial = 0;
  @Expose() append(text: string) {
    this.rows = [
      ...(this.rows ?? textRows(this.ui.context['message-bar.items'])),
      { id: 'notice-' + ++this.serial, text },
    ];
  }
  @Action({ label: '清空消息' }) @Expose() clear() {
    this.rows = [];
  }
  @Action({ label: '恢复输入' }) restore() {
    this.rows = undefined;
  }
  bindings() {
    return this.rows ? { 'message-bar.items': this.rows } : {};
  }
}
