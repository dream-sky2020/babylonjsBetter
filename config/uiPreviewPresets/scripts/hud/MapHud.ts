import { UIScript, Input, Action, Expose, UIEmitter, UIEvent } from '@/core/ui-script';
export default class MapHud extends UIScript {
  @Input({ optional: true }) mapId?: string | null;
  @Input({ optional: true }) statusText?: string;
  @UIEvent() requested = new UIEmitter<void>();
  bindings() {
    return this.statusText === undefined && this.mapId === undefined
      ? {}
      : { 'map.name': '地图：' + (this.mapId ?? '未加载'), 'map.status': '状态：' + (this.statusText ?? '') };
  }
  @Action() @Expose() next() {
    this.requested.emit();
    this.ui.send('map.next');
  }
}
