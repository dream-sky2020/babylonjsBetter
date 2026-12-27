import { JsonParameters } from './JsonParameters';
import { useEffect, useState } from 'react';
import { effectFlags, effectNumbers, effectPlay } from '@/core/skill-effect/actions';
import { readSkillEffectLibrary, type SkillEffectPreset } from '@/core/skill-effect/library';

function PresetField({ value, change }: { value: string; change(id: string): void }) {
  const [items, setItems] = useState<SkillEffectPreset[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    readSkillEffectLibrary(controller.signal).then(lib => {
      if (!controller.signal.aborted) setItems(lib.items.filter(item => item.id && !item.error));
    }).catch(err => { if (!controller.signal.aborted) setError(String(err)); });
    return () => controller.abort();
  }, []);
  return <label className="field"><span>特效预设</span>
    {items.length ? <select value={value} onChange={e => change(e.target.value)}>
      <option value="">选择特效预设</option>
      {value && !items.some(item => item.id === value) && <option value={value}>{value}（未找到）</option>}
      {items.map(item => <option key={item.id} value={item.id}>{item.name} · {item.id}</option>)}
    </select> : <input value={value} placeholder="特效预设 ID" onChange={e => change(e.target.value)} />}
    {error && <small>{error}</small>}
  </label>;
}

export function SkillEffectActionFields({ id, parameters: p, onChange }: {
  id: string; parameters: Record<string, unknown>; onChange(value: Record<string, unknown>): void;
}) {
  function set(key: string, value: unknown) {
    const next = { ...p };
    if (value === '') delete next[key];
    else next[key] = value;
    onChange(next);
  }
  return <>
    {id === effectPlay && <PresetField value={String(p.presetId ?? '')} change={value => set('presetId', value)} />}
    <label className="field"><span>特效分组{id === effectPlay ? '（可选）' : ''}</span>
      <input value={String(p.group ?? '')} onChange={e => set('group', e.target.value)} />
    </label>
    {id === effectPlay && <>
      {Object.entries(effectFlags).map(([key, label]) => <label key={key}><input type="checkbox"
        checked={p[key] === true} onChange={e => set(key, e.target.checked)} />{label}</label>)}
      <details><summary>播放参数与入参</summary>
        {Object.entries(effectNumbers).map(([key, label]) => <label className="field" key={key}>
          <span>{label}</span><input type="number" step={key === 'seed' ? 1 : 'any'} placeholder="默认"
            value={String(p[key] ?? '')} onChange={e => set(key, e.target.value === '' ? '' : e.target.valueAsNumber)} />
        </label>)}
        <JsonParameters label="特效入参（JSON 对象）" key={String(p.presetId)}
          parameters={p.inputs as Record<string, unknown> | undefined} onChange={value => set('inputs', value)} />
      </details>
    </>}
  </>;
}
