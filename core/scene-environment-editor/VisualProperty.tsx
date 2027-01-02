import { useId, useState } from 'react';
import type { EnvironmentField } from './sceneEnvironmentFields.ts';
const vectorDefaults = (path: string): [string, string, string] =>
  path === 'scaling' ? ['1', '1', '1'] : ['0', '0', '0'];
export function VectorField({
  field,
  value,
  onChange,
  locked = [],
}: {
  locked?: number[];
  field: EnvironmentField;
  value: string;
  onChange(value: string): void;
}) {
  const defaults = vectorDefaults(field.path);
  const [axes, setAxes] = useState<[string, string, string]>(() => {
    if (!value) return defaults;
    const parsed = JSON.parse(value) as [number, number, number];
    return parsed.map(String) as [string, string, string];
  });
  const updateAxis = (index: number, text: string) => {
    const next = [...axes] as [string, string, string];
    next[index] = text;
    setAxes(next);
    const numbers = next.map(Number);
    onChange(
      next.every((part) => part.trim() !== '') && numbers.every(Number.isFinite)
        ? JSON.stringify(numbers)
        : `[${next.join(',')}]`,
    );
  };
  return (
    <div className="environment-vector-field">
      <div className="environment-vector-caption">
        <span>{field.label}</span>
        {field.optional &&
          (value ? (
            <button
              type="button"
              title={`清空${field.label}，使用运行时默认值`}
              aria-label={`${field.label}使用默认值`}
              onClick={() => {
                setAxes(defaults);
                onChange('');
              }}
            >
              默认
            </button>
          ) : (
            <small title="未设置，使用运行时默认值">默认</small>
          ))}
      </div>
      <div className="environment-vector-axes">
        {(['X', 'Y', 'Z'] as const).map((axis, index) => (
          <label key={axis} className="environment-vector-axis" data-axis={axis.toLowerCase()}>
            <b>{axis}</b>
            <input
              aria-label={`${field.label} ${axis}`}
              type="number"
              step={field.integer ? 1 : 'any'}
              min={field.min}
              disabled={locked.includes(index)}
              value={axes[index]}
              onChange={(event) => updateAxis(index, event.currentTarget.value)}
            />
          </label>
        ))}
      </div>
    </div>
  );
}

function TextureControls({ value, onChange }: { value: string; onChange(v: string): void }) {
  const id = useId();
  const [paths, setPaths] = useState<string[]>([]);
  let settings: Record<string, unknown> = { tileSize: 1 };
  try {
    if (value) settings = { ...settings, ...JSON.parse(value) };
  } catch {}
  const set = (key: string, v: unknown) => onChange(JSON.stringify({ ...settings, [key]: v }));
  return (
    <details>
      <summary>纹理与采样</summary>
      <label>
        资源路径
        <input
          list={id}
          value={String(settings.path ?? '')}
          placeholder="resources/..."
          onFocus={() => {
            if (!paths.length)
              void import('../resources/resourceManifest.ts').then((m) =>
                setPaths(m.readBundledResourceAssetPaths().filter((p) => /\.(png|webp|jpe?g)$/i.test(p))),
              );
          }}
          onChange={(e) => (e.target.value ? set('path', e.target.value) : onChange(''))}
        />
      </label>
      <datalist id={id}>
        {paths
          .filter((p) => p.includes(String(settings.path ?? '')))
          .slice(0, 50)
          .map((p) => (
            <option key={p} value={p} />
          ))}
      </datalist>
      {settings.path != null && (
        <>
          {Object.entries({
            tileSize: '重复宽度',
            tileDepth: '重复深度',
            offsetU: 'U 偏移',
            offsetV: 'V 偏移',
            rotationDeg: '旋转角度',
          }).map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                type="number"
                step="any"
                value={String(settings[key] ?? '')}
                onChange={(e) => set(key, e.target.value === '' ? undefined : e.target.valueAsNumber)}
              />
            </label>
          ))}
          <label>
            采样
            <select
              value={String(settings.sampling ?? 'nearest')}
              onChange={(e) => set('sampling', e.target.value)}
            >
              {['nearest', 'bilinear', 'trilinear', 'prescaled-2x', 'prescaled-4x', 'prescaled-8x'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            平铺
            <select value={String(settings.wrap ?? 'repeat')} onChange={(e) => set('wrap', e.target.value)}>
              {['repeat', 'mirror', 'clamp'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            多级纹理
            <input
              type="checkbox"
              checked={settings.mipmaps !== false}
              onChange={(e) => set('mipmaps', e.target.checked)}
            />
          </label>
          <button type="button" onClick={() => onChange('')}>
            移除纹理
          </button>
        </>
      )}
    </details>
  );
}

export function VisualProperty({
  field: f,
  value,
  onChange,
}: {
  field: EnvironmentField;
  value: string;
  onChange: (text: string) => void;
}) {
  if (f.path === 'material.texture' || f.path === 'geometry.tiledTexture')
    return <TextureControls value={value} onChange={onChange} />;
  if (f.type === 'vector') return <VectorField field={f} value={value} onChange={onChange} />;
  return (
    <label>
      <span>
        {f.label}
        {f.optional ? '（可选）' : ''}
      </span>
      {f.type === 'boolean' || f.type === 'select' ? (
        <select aria-label={f.label} value={value} onChange={(e) => onChange(e.target.value)}>
          {f.optional && <option value="">默认 / 不设置</option>}
          {(f.type === 'boolean' ? ['true', 'false'] : (f.options ?? [])).map((option) => (
            <option key={option} value={option}>
              {option === 'true'
                ? '是'
                : option === 'false'
                  ? '否'
                  : option === 'unlit'
                    ? '不受光照'
                    : option === 'lit'
                      ? '受光照'
                      : option}
            </option>
          ))}
        </select>
      ) : f.type === 'json' ? (
        <textarea aria-label={f.label} rows={5} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <span className="visual-scalar">
          {f.type === 'color' && (
            <input
              type="color"
              aria-label={f.label + '取色'}
              value={/^#[a-f0-9]{6}$/i.test(value) ? value : '#000000'}
              onChange={(e) => onChange(e.target.value)}
            />
          )}
          <input
            aria-label={f.label}
            type={f.type === 'number' ? 'number' : 'text'}
            step={f.integer ? 1 : 'any'}
            min={f.min}
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
        </span>
      )}
    </label>
  );
}
