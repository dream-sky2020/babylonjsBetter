import {
  UIScript,
  NodeRef,
  Property,
  State,
  Action,
  Expose,
  UIEvent,
  UIEmitter,
  type UINode,
} from '../../../../core/ui-script/index.ts';

/** 挂在按钮上。把要显示或隐藏的容器拖入 target。 */
export default class TogglePanel extends UIScript {
  @NodeRef({ label: '目标节点' }) target!: UINode;
  @Property({ label: '初始显示' }) initiallyVisible = true;
  @State() opened = true;
  @UIEvent() changed = new UIEmitter<boolean>();

  onMount() {
    this.setOpen(this.initiallyVisible);
  }

  @Expose()
  setOpen(opened: boolean) {
    this.opened = opened;
    this.target.visible = opened;
    this.changed.emit(opened);
  }

  @Action({ label: '切换显示' })
  toggle() {
    this.setOpen(!this.opened);
  }
}
