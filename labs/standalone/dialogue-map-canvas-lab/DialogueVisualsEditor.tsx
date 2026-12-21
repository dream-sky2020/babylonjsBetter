import { useEffect, useState } from 'react';
import { DIALOGUE_VISUALS_ERROR, isDialogueVisuals } from '@/core/dialogue-map/dialogueVisuals';
import type { DialogueVisuals } from '@/core/dialogue-map/dialogueMap.types';

export function DialogueVisualsEditor({ visuals, onChange }: {
  visuals?: DialogueVisuals;
  onChange(value?: DialogueVisuals): void;
}) {
  const saved = visuals ? JSON.stringify(visuals, null, 2) : '';
  const [draft, setDraft] = useState(saved);
  const [error, setError] = useState('');
  useEffect(() => { setDraft(saved); setError(''); }, [saved]);

  function apply() {
    if (!draft.trim()) { onChange(); return; }
    try {
      const parsed: unknown = JSON.parse(draft);
      if (!isDialogueVisuals(parsed)) { setError(DIALOGUE_VISUALS_ERROR); return; }
      const normalized = JSON.stringify(parsed, null, 2);
      setDraft(normalized);
      setError('');
      if (normalized !== saved) onChange(parsed);
    } catch {
      setError('请输入有效的 JSON。');
    }
  }

  return <details className="field">
    <summary>立绘与 CG{visuals ? ' · 已配置' : ''}</summary>
    <label className="field"><span>本句演出更新（visuals）</span>
      <textarea rows={Math.min(14, Math.max(5, draft.split('\n').length))} spellCheck={false} value={draft}
        placeholder={'{\n  "characters": { "dragon": { "src": "resources/龙猫立绘.jpeg", "crop": { "x": 0, "y": 16, "width": 1500, "height": 1480 } } },\n  "illustration": null\n}'}
        onChange={event => { setDraft(event.target.value); setError(''); }} />
    </label>
    <small>立绘 crop 按原图像素取图。x、y 从左上角起算，width、height 为取图宽高。后续句可单独更新 crop，填 null 恢复整图。</small>
    <div className="collection-actions">
      <button type="button" disabled={draft === saved} onClick={apply}>应用演出更新</button>
    </div>
    {error && <p role="alert">{error}</p>}
  </details>;
}
