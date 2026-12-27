import { useState } from 'react';

export function JsonParameters({ label = '参数（JSON 对象）', parameters, onChange }: { label?: string; parameters?: Record<string, unknown>; onChange(value: Record<string, unknown>): void }) {
  const [draft, setDraft] = useState<string>();
  const [error, setError] = useState('');
  return <label className="field"><span>{label}</span><textarea value={draft ?? JSON.stringify(parameters ?? {}, null, 2)}
    onChange={e => setDraft(e.target.value)} onBlur={() => {
      if (draft === undefined) return;
      try {
        const value: unknown = JSON.parse(draft);
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
        onChange(value as Record<string, unknown>); setDraft(undefined); setError('');
      } catch { setError('请输入有效的 JSON 对象。'); }
    }} />{error ? <span role="alert">{error}</span> : null}</label>;
}
