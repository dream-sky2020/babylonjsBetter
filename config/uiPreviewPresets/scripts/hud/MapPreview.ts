import { UIPreviewScript } from '@/core/ui-script';
import type MapHud from './MapHud.ts';
export default class MapPreview extends UIPreviewScript<MapHud> {
  onReady() {
    this.target.requested.on(() =>
      this.provideInputs({ mapId: this.target.mapId === '遗迹' ? '营地' : '遗迹', statusText: '预览' }),
    );
  }
}
