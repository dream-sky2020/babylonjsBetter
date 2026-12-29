import { UIPreviewScript } from '@/core/ui-script';
import type Timeline from './Timeline.ts';
export default class TimelinePreview extends UIPreviewScript<Timeline> {
  onPrepare() {
    this.target.display(String(this.target.node.data.props.order).split('|'), 0);
  }
  onReady() {
    this.target.requested.on((path) => {
      this.target.cursor = path === 'turn:reset' ? 0 : (this.target.cursor ?? 0) + 1;
    });
  }
}
