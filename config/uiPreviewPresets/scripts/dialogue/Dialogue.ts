import { UIScript, Input, Expose, Action, State, UIEvent, UIEmitter } from '@/core/ui-script';
import { dialogueBindings, type Line } from './dialogue.logic.ts';
import { textRows } from '../shared/fields.logic.ts';

export default class Dialogue extends UIScript {
  @Input({ optional: true }) line?: Line;
  @State() lastChoice = '';
  @UIEvent() requested = new UIEmitter<string>();
  @Expose() showLine(line: Line) {
    this.line = line;
  }
  @Expose() reset() {
    this.line = undefined;
    this.lastChoice = '';
  }
  bindings() {
    return this.line ? dialogueBindings(this.line) : {};
  }
  private request(action: string) {
    this.requested.emit(action);
    this.ui.send(action);
  }
  @Action() @Expose() next() {
    this.request('dialogue.next');
  }
  @Action() @Expose() cancel() {
    this.request('dialogue.cancel');
  }
  @Expose() choose(id: string) {
    const rows = this.line?.choices ?? textRows(this.ui.context['dialogue.choices']);
    if (!rows.some((row) => row.id === id)) return this.warn('无效选项 ' + id);
    this.lastChoice = id;
    this.request('dialogue.choose:' + encodeURIComponent(id));
  }
  onAction(path: string) {
    if (!path.startsWith('dialogue.choose:')) return false;
    this.choose(decodeURIComponent(path.slice('dialogue.choose:'.length)));
    return true;
  }
}
