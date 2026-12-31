import { UIScript, Expose } from '@/core/ui-script';
import type { UiItemScope } from '../../../../core/ui-document/uiRuntimeView.ts';
import { exampleAction } from './runtimeExamples.logic.ts';
export default class Dynamic extends UIScript {
  @Expose() add() {
    this.onAction(this.ui.tree.hasNode('stack') ? 'demo:spawn' : 'demo:add');
  }
  onAction(path: string, _value?: string, item?: UiItemScope) {
    if (path === 'demo:copy') {
      const first = this.ui.tree.getChildren('stack')[0];
      if (first) {
        const serial = Number(this.ui.context.serial ?? 0) + 1;
        const copy = this.ui.instantiate(this.ui.requireNode(first.id));
        copy.root.text = '副本 ' + serial + '     ·     点击移除';
        copy.root.set('action', 'demo:remove:' + copy.id);
        this.ui.update({ ...this.ui.context, serial });
      }
      return true;
    }
    return exampleAction(this.ui.tree, path, item, this.ui);
  }
}
