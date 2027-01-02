import { PushMotionEditor } from './PushMotionEditor';
import { motionPaths } from '@/core/dungeon-actions/pushMotion';
import { useState } from 'react';
import { createDefaultDungeonAgentControllerRegistry } from '@/core/dungeon-agent/dungeonAgent.controllers';
import { DUNGEON_PLAYER_TARGET_ID } from '@/core/dungeon-interaction/dungeonActorAction';
import type { DungeonMapDocumentV2 } from '@/core/map-document/dungeonMapDocument.types';
import { serviceDefaults, serviceErrors, type ServiceField } from '../../kit/serviceActions';
import { catalog } from './serviceCatalog';
import { JsonParameters } from './JsonParameters';
import { SkillEffectActionFields } from './SkillEffectActionFields';
import { TileField } from './TileField';

export function DungeonServiceIdField({ value, onChange }: { value: string; onChange(value: string): void }) {
  const [query, search] = useState('');
  const chosen = catalog.get(value);
  const groups = new Map<string, Array<[string, string]>>();
  for (const [id, spec] of catalog) {
    if (
      id !== value &&
      ![id, spec.label, spec.owner, spec.category, spec.description]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase())
    )
      continue;
    if (!groups.has(spec.category)) groups.set(spec.category, []);
    groups.get(spec.category)!.push([id, spec.label]);
  }
  return (
    <div className="field">
      <span>服务指令</span>
      <input
        type="search"
        aria-label="搜索服务"
        placeholder="搜索名称、模块或指令 ID"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      <select
        aria-label="选择常用服务"
        value={chosen ? value : ''}
        onChange={(e) => {
          onChange(e.target.value);
          search('');
        }}
      >
        <option value="">自定义服务</option>
        {[...groups].map(([name, entries]) => (
          <optgroup key={name} label={name}>
            {entries.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {chosen ? (
        <small>
          {chosen.description} · {chosen.owner} · {value}
        </small>
      ) : (
        <input placeholder="服务指令 ID" value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}

const controllers = Object.fromEntries(
  [...createDefaultDungeonAgentControllerRegistry()].map(([id, c]) => [id, c.label]),
);
type Params = Record<string, unknown>;
function object(value: unknown): Params {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Params) : {};
}
function Fields({
  fields,
  value,
  map,
  change,
}: {
  fields: Record<string, ServiceField>;
  value: Params;
  map?: DungeonMapDocumentV2;
  change(v: Params): void;
}) {
  return (
    <>
      {fields.pushMode && (
        <PushMotionEditor value={value} change={change} agent={!!fields.receivedPushMode} service />
      )}
      {Object.entries(fields)
        .filter(([key]) => !fields.pushMode || !motionPaths.has(key))
        .map(([key, field]) => (
          <Field
            key={key}
            field={field}
            value={value[key] ?? field.default}
            map={map}
            change={(v) => {
              const next = { ...value };
              for (const [name, entry] of Object.entries(fields)) {
                if (entry.kind === 'boolean' && !entry.optional && next[name] === undefined)
                  next[name] = entry.default ?? false;
              }
              if (v === undefined) delete next[key];
              else next[key] = v;
              change(next);
            }}
          />
        ))}
    </>
  );
}
function Field({
  field: f,
  value,
  map,
  change,
}: {
  field: ServiceField;
  value: unknown;
  map?: DungeonMapDocumentV2;
  change(v: unknown): void;
}) {
  const text = typeof value === 'string' ? value : '';
  if (f.kind === 'object')
    return <Fields fields={f.fields ?? {}} value={object(value)} change={change} map={map} />;
  if (f.kind === 'array' && f.item) {
    const items: unknown[] = Array.isArray(value) ? value : [];
    const item = f.item;
    return (
      <fieldset>
        <legend>
          {f.label} · {items.length}
        </legend>
        {items.map((v, i) => (
          <fieldset key={items.length + '-' + i}>
            <legend>#{i + 1}</legend>
            <Field
              field={item}
              value={v}
              map={map}
              change={(next) => change(items.map((old, j) => (i === j ? next : old)))}
            />
            <button type="button" onClick={() => change(items.filter((_, j) => i !== j))}>
              移除第 {i + 1} 项
            </button>
          </fieldset>
        ))}
        <button type="button" onClick={() => change([...items, item.fields ? serviceDefaults(item.fields) : ''])}>
          添加一项
        </button>
      </fieldset>
    );
  }
  if (f.kind === 'json') return <JsonParameters label={f.label} parameters={object(value)} onChange={change} />;
  if (f.kind === 'tile') return <TileField value={text} map={map} onChange={(v) => change(v || undefined)} />;
  if (f.kind === 'boolean')
    return (
      <label>
        <input type="checkbox" checked={value === true} onChange={(e) => change(e.target.checked)} />
        {f.label}
      </label>
    );
  if (f.kind === 'integer' || f.kind === 'number')
    return (
      <label className="field">
        <span>{f.label}</span>
        <input
          type="number"
          min={f.min}
          max={f.max}
          step={f.kind === 'integer' ? 1 : 'any'}
          value={typeof value === 'number' ? value : ''}
          onChange={(e) => change(e.target.value === '' ? undefined : e.target.valueAsNumber)}
        />
      </label>
    );
  let options = f.kind === 'controller' ? controllers : f.options;
  if (map && ['agent', 'entity', 'actor'].includes(f.kind)) {
    options = Object.fromEntries(
      map.entities
        .filter((e) => f.kind === 'entity' || (e.entityType === 'dungeon-agent' && e.enabled !== false))
        .map((e) => [e.id, e.name ? e.name + ' · ' + e.id : e.id]),
    );
    if (f.kind === 'actor') options[DUNGEON_PLAYER_TARGET_ID] = '玩家';
  }
  return (
    <label className="field">
      <span>{f.label}</span>
      {options ? (
        <select value={text} onChange={(e) => change(e.target.value || undefined)}>
          <option value="">{f.optional ? '保持原值' : '请选择'}</option>
          {text && !Object.hasOwn(options, text) && <option value={text}>{text}（未找到）</option>}
          {Object.entries(options).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      ) : (
        <input value={text} onChange={(e) => change(e.target.value || undefined)} />
      )}
    </label>
  );
}
export function DungeonKnownServiceParameters({
  id,
  parameters = {},
  map,
  onChange,
}: {
  id: string;
  parameters?: Params;
  map?: DungeonMapDocumentV2;
  onChange(value: Params): void;
}) {
  const spec = catalog.get(id);
  if (!spec) return null;
  const errors = serviceErrors(spec, parameters);
  return (
    <div key={id}>
      {spec.editor === 'skill-effect' ? (
        <SkillEffectActionFields id={id} parameters={parameters} onChange={onChange} />
      ) : (
        <Fields fields={spec.fields} value={parameters} map={map} change={onChange} />
      )}
      {errors.length > 0 && <small role="alert">{errors.join('，')}</small>}
      <details>
        <summary>原始参数 JSON</summary>
        <JsonParameters parameters={parameters} onChange={onChange} />
      </details>
    </div>
  );
}
