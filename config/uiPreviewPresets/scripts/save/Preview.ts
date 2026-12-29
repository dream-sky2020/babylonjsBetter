import { UIPreviewScript, Action } from '@/core/ui-script';
import type SaveMenu from './SaveMenu.ts';
export default class SavePreview extends UIPreviewScript<SaveMenu> {
  private off?: () => void;
  private serial = 0;
  onReady() {
    this.off = this.target.requested.on((action) => {
      const m = structuredClone(this.target.model);
      if (action.startsWith('select:')) m.selected = action.slice(7);
      if (action.startsWith('create:')) {
        const id = 'sample-' + ++this.serial;
        m.rows.push({
          id,
          name: action.slice(7) || '新存档',
          map: null,
          version: 1,
          createdAt: new Date().toISOString(),
          runTimeMs: 0,
          saveCount: 1,
        });
        m.selected = id;
      }
      if (action.startsWith('delete:')) {
        m.rows = m.rows.filter((r) => r.id !== action.slice(7));
        m.selected = m.rows[0]?.id ?? null;
      }
      m.message = '仅模拟 · ' + action;
      this.target.data = m;
    });
  }
  @Action({ label: '恢复示例' }) reset() {
    this.target.data = undefined;
    this.target.cancelDelete();
    this.target.setName('');
  }
  onDestroy() {
    this.off?.();
  }
}
