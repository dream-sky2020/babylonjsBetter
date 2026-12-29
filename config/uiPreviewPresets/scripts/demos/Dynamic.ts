import { UIScript, Expose } from '@/core/ui-script';
import type { UiItemScope } from '../../../../core/ui-document/uiRuntimeView.ts';
import { exampleAction } from './runtimeExamples.logic.ts';
export default class Dynamic extends UIScript {
  @Expose() add() {
    this.onAction(this.ui.tree.hasNode('stack') ? 'demo:spawn' : 'demo:add');
  }
  onAction(path: string, _value?: string, item?: UiItemScope) {
    const handled = exampleAction(this.ui.tree, path, item);
    if (handled) this.ui.update(this.ui.tree.getSnapshot().values);
    return handled;
  }
}
