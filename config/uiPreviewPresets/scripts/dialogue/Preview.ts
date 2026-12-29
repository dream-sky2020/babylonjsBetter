import { UIPreviewScript, Action, State } from '@/core/ui-script';
import type Dialogue from './Dialogue.ts';

export default class DialoguePreview extends UIPreviewScript<Dialogue> {
  @State() step = 0;
  private unsubscribe?: () => void;
  onReady() {
    this.unsubscribe = this.target.requested.on((action) => {
      if (action === 'dialogue.cancel') {
        this.target.showLine({ text: '对话已结束', canAdvance: false });
      } else if (action === 'dialogue.next') {
        if (this.step++ % 2 === 0) this.target.showLine({ label: '向导', text: '雨停了，我们继续出发。' });
        else this.restore();
      } else this.target.showLine({ text: '已选择 · ' + this.target.lastChoice, label: '向导' });
    });
  }
  @Action({ label: '恢复预设对白' }) restore() {
    this.step = 0;
    this.target.reset();
  }
  @Action({ label: '长文本' }) longLine() {
    this.target.showLine({ text: '沿着石墙向前走，穿过回廊后请留意左侧的灯光。'.repeat(6), label: '向导' });
  }
  @Action({ label: '测试选择' }) choices() {
    this.target.showLine({
      text: '接下来去哪里？',
      choices: [
        { id: '钟楼', text: '去钟楼' },
        { id: '营地', text: '返回营地' },
      ],
      canAdvance: false,
    });
  }
  onDestroy() {
    this.unsubscribe?.();
  }
}
