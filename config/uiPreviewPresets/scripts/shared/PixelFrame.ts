import { UIScript, Action, Expose } from '@/core/ui-script';
export default class PixelFrame extends UIScript {
  @Expose() frame(id: string) {
    this.node.set('frame', id);
  }
  @Expose() scale(value: number) {
    this.node.set('pixelScale', value);
  }
  @Action({ label: '切换像素倍率' }) toggle() {
    this.scale(this.node.data.props.pixelScale === 1 ? 2 : 1);
  }
}
