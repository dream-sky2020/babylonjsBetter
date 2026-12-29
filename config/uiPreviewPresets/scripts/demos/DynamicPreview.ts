import { UIPreviewScript, Action } from '@/core/ui-script';
import type Dynamic from './Dynamic.ts';
export default class DynamicPreview extends UIPreviewScript<Dynamic> {
  @Action({ label: '批量增加 5 项' }) populate() {
    for (let i = 0; i < 5; i++) this.target.add();
  }
}
