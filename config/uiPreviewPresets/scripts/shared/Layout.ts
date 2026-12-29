import { resolveUiNodeLayout } from '../../../../core/ui-document/uiDocument.layout.ts';
import { UIScript, Action, Expose } from '@/core/ui-script';
export default class Layout extends UIScript {
  private initial?: typeof this.node.data.layout;
  private size?: { width: number; height: number };
  onMount() {
    this.size = resolveUiNodeLayout(this.ui.tree.getSnapshot().document, this.node.data)?.layout;
    this.initial = structuredClone(this.node.data.layout);
  }
  @Expose() resize(width: number, height: number) {
    this.node.setSize(width, height);
  }
  @Action({ label: '测试窄布局' }) compact() {
    if (this.size) this.resize(Math.round(this.size.width * 0.65), this.size.height);
  }
  @Action({ label: '恢复布局' }) restore() {
    if (this.initial) this.ui.tree.setLayout(this.node.id, this.initial);
  }
}
