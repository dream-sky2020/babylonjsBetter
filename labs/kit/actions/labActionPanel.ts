import { createLabJson, createLabStatus, type LabUi } from '../labUi';
import type { LabActionDispatcher } from './LabActionDispatcher';

const statusLabels = { handled: '已处理', ignored: '未处理', blocked: '被锁阻止', error: '执行出错' };
const sourceLabels = { keyboard: '键盘', ui: '按钮' };

export function createLabActionPanel(ui: LabUi, actions: LabActionDispatcher): () => void {
  const panel = ui.addPanel('system-player-actions', '玩家动作', { category: 'diagnostics', defaultCollapsed: true });
  const registered = createLabStatus('');
  const locks = createLabStatus('');
  const records = createLabJson('');
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.textContent = '清空动作记录';
  clear.onclick = () => actions.clearRecords();
  panel.content.append(registered, locks, records, clear);

  const render = () => {
    const entries = actions.getActions();
    const activeLocks = actions.getLocks();
    registered.textContent = entries.map(({ id, label, ownerId }) => `${label} · ${id} · ${ownerId}`).join('\n') || '暂无已注册动作。';
    locks.textContent = activeLocks.length
      ? activeLocks.map(({ label, allowActions }) => `${label} · 放行 ${allowActions.join('、') || '无'}`).join('\n')
      : '当前无输入锁。';
    records.textContent = actions.records.slice(-25).reverse().map(({ sequence, actionId, source, status, reason }) =>
      `#${sequence} ${sourceLabels[source]} · ${actionId} · ${statusLabels[status]}${reason ? ` · ${reason}` : ''}`
    ).join('\n') || '尚无动作记录。';
    clear.disabled = !actions.records.length;
  };
  registered.style.whiteSpace = locks.style.whiteSpace = 'pre-line';
  let frame = 0;
  const off = actions.subscribe(() => {
    if (!panel.content.hidden && !frame) frame = requestAnimationFrame(() => { frame = 0; render(); });
  });
  const visibility = new MutationObserver(() => { if (!panel.content.hidden) render(); });
  visibility.observe(panel.content, { attributes: true, attributeFilter: ['hidden'] });
  render();
  return () => {
    off();
    visibility.disconnect();
    if (frame) cancelAnimationFrame(frame);
    panel.root.remove();
  };
}
