import { ModelBindings } from '../../core/scene-environment-editor/ModelBindings.tsx';
import { parseModelMaterialBindings } from '../../core/model/material/modelMaterialBindings.ts';
import { useId, useState, useRef } from 'react';
import type { IEntity } from '../../core/entity/entity.types.ts';
import { validateVisualObjects } from '../../core/entity/components/visual-objects.component.ts';
import {
  visualCollection,
  visualDeclarations,
  visualKey,
  type VisualObjectDefinition as Item,
} from '../../core/visual-object/visualObjects.ts';
import {
  visualKindLabels as labels,
  addEnvironmentObject,
  type EnvironmentObjectKind,
} from '../../core/scene-environment-editor/sceneEnvironmentObjects.ts';
import {
  environmentFields,
  commonEnvironmentFields,
  fieldValue,
  formatField,
  assign,
  parseField,
  isLayoutField,
  type EnvironmentField,
} from '../../core/scene-environment-editor/sceneEnvironmentFields.ts';
import { VisualProperty } from '../../core/scene-environment-editor/VisualProperty.tsx';
import './visualObjects.css';

type Props = {
  value: unknown;
  label: string;
  checkClass: string;
  entity: IEntity;
  onChange(value: unknown): void;
};

function Property({
  field,
  initial,
  apply,
}: {
  field: EnvironmentField;
  initial: string;
  apply(text: string): void;
}) {
  const [text, setText] = useState(initial);
  const latest = useRef(initial);
  const instant = field.type === 'select' || field.type === 'boolean';
  return (
    <div
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
          e.preventDefault();
          e.target.blur();
        }
      }}
      onBlur={(e) => {
        if (!instant && latest.current !== initial && !e.currentTarget.contains(e.relatedTarget))
          apply(latest.current);
      }}
    >
      <VisualProperty
        field={field}
        value={text}
        onChange={(next) => {
          latest.current = next;
          setText(next);
          if (instant) apply(next);
        }}
      />
    </div>
  );
}

function ModelPicker({ choose }: { choose(path: string): void }) {
  const [paths, setPaths] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const list = useId();
  return (
    <div>
      <input
        aria-label="搜索模型"
        placeholder="搜索或输入 resources 模型路径"
        value={query}
        list={list}
        onFocus={() => {
          if (!paths.length)
            void import('../../core/resources/resourceManifest.ts').then(async (m) =>
              setPaths((await m.loadModelAssetManifest()).map((p) => p.replace(/^\/+/, ''))),
            );
        }}
        onChange={(e) => setQuery(e.target.value)}
      />
      <datalist id={list}>
        {paths
          .filter((p) => /\.gl(tf|b)$/i.test(p) && p.toLowerCase().includes(query.toLowerCase()))
          .slice(0, 60)
          .map((p) => (
            <option key={p} value={p} />
          ))}
      </datalist>
      <button type="button" disabled={!query} onClick={() => choose(query)}>
        使用模型
      </button>
    </div>
  );
}

function Overrides({
  item,
  apply,
}: {
  item: Extract<Item, { kind: 'model' }>;
  apply(value: Partial<Item>): void;
}) {
  const [advanced, set] = useState(JSON.stringify(item.materialOverrides ?? [], null, 2));
  const [error, fail] = useState('');
  return (
    <details>
      <summary>材质与共享贴图</summary>
      <ModelBindings initial={item.materialOverrides} advanced={advanced} setAdvanced={set} />
      <button
        type="button"
        onClick={() => {
          try {
            apply({ materialOverrides: parseModelMaterialBindings(JSON.parse(advanced)) });
            fail('');
          } catch (e) {
            fail(String(e));
          }
        }}
      >
        应用材质覆盖
      </button>
      {error && <small role="alert">{error}</small>}
    </details>
  );
}

export function VisualObjectsField({ value, entity, label, onChange }: Props) {
  const rows: Item[] = Array.isArray(value) ? value : [];
  const [selection, select] = useState<string[]>([]);
  const [kind, setKind] = useState<EnvironmentObjectKind>('box');
  const [error, setError] = useState('');
  const [drag, startDrag] = useState('');
  const selected = rows.filter((o) => selection.includes(o.id));
  if (!selected.length && rows.length) selected.push(rows[0]);
  const active = selected[0];
  const many = selected.length > 1;
  const ids = new Set(selected.map((o) => o.id));
  let preset: ReturnType<typeof visualCollection>;
  try {
    preset = visualCollection(rows);
  } catch (e) {
    return (
      <div role="alert">
        {String(e)}
        <textarea
          defaultValue={JSON.stringify(rows, null, 2)}
          onBlur={(event) => {
            try {
              const next = JSON.parse(event.target.value);
              if (Array.isArray(next)) onChange(next);
            } catch {
              event.target.setCustomValidity('请输入合法 JSON');
            }
          }}
        />
      </div>
    );
  }
  const refs = entity.components
    .filter((c) => c.type === 'visual-state')
    .flatMap((c) => (Array.isArray(c.states) ? c.states : []));
  const commit = (next: Item[], focus?: string[]) => {
    const issues = validateVisualObjects({ id: 'visual', type: 'visual-objects', version: 2, objects: next });
    if (issues.length) {
      setError(issues.join(' '));
      return;
    }
    const missing = refs.flatMap((s) =>
      Object.keys(s.enabled ?? {})
        .filter((id) => !next.some((o) => o.id === id))
        .map((id) => s.id + ' → ' + id),
    );
    if (missing.length) {
      setError('请先处理视觉状态引用 ' + missing.join('、'));
      return;
    }
    try {
      onChange(next);
      if (focus) select(focus);
      setError('');
    } catch (e) {
      setError(String(e));
    }
  };
  function add(path?: string) {
    try {
      const { preset: next, selectedId } = addEnvironmentObject(preset, kind, path);
      const added = visualDeclarations(next).find((o) => visualKey(o) === selectedId)!;
      commit([...rows, added], [added.id]);
    } catch (e) {
      setError(String(e));
    }
  }
  const change = (patch: Partial<Item>) =>
    commit(rows.map((o) => (ids.has(o.id) ? ({ ...o, ...patch } as Item) : o)));
  const subtree = new Set(ids);
  for (let size = -1; size !== subtree.size; ) {
    size = subtree.size;
    for (const o of rows) if (o.parentId && subtree.has(o.parentId)) subtree.add(o.id);
  }
  const copy = () => {
    const names = new Set(rows.map((o) => o.id)),
      map = new Map<string, string>();
    for (const id of subtree) {
      let n = 1;
      const prefix = id.slice(0, 84) + '-copy-';
      while (names.has(prefix + n)) n++;
      map.set(id, prefix + n);
      names.add(prefix + n);
    }
    const copies = structuredClone(rows.filter((o) => subtree.has(o.id)));
    copies.forEach((o, i) => {
      o.id = map.get(o.id)!;
      o.name += ' 副本';
      o.order = rows.length + i;
      if (o.parentId) o.parentId = map.get(o.parentId) ?? o.parentId;
    });
    commit(
      [...rows, ...copies],
      selected.map((o) => map.get(o.id)!),
    );
  };
  const order = [...rows].sort((a, b) => (a.order ?? rows.indexOf(a)) - (b.order ?? rows.indexOf(b)));
  function tree(parent: string | null, depth = 0): React.ReactNode {
    return order
      .filter((o) => (o.parentId ?? null) === parent)
      .map((o) => (
        <div key={o.id}>
          <div
            className="vo-item"
            style={{ paddingLeft: depth * 12 }}
            draggable
            onDragStart={(e) => {
              e.stopPropagation();
              startDrag(o.id);
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const item = order.find((r) => r.id === drag);
              if (!item || item === o) return;
              const list = order.filter((r) => r !== item);
              list.splice(list.indexOf(o), 0, { ...item, parentId: o.parentId });
              commit(
                list.map((r, i) => ({ ...r, order: i })),
                [drag],
              );
            }}
          >
            <button
              type="button"
              aria-pressed={ids.has(o.id)}
              title={o.id}
              onClick={(e) =>
                select(
                  e.ctrlKey || e.metaKey
                    ? ids.has(o.id)
                      ? [...ids].filter((id) => id !== o.id)
                      : [...ids, o.id]
                    : [o.id],
                )
              }
            >
              {o.name}
            </button>
            <input
              type="checkbox"
              aria-label={o.name + ' 启用'}
              checked={o.enabled !== false}
              onChange={() => commit(rows.map((r) => (r === o ? { ...o, enabled: o.enabled === false } : r)))}
            />
          </div>
          {tree(o.id, depth + 1)}
        </div>
      ));
  }
  const fields: EnvironmentField[] = !active
    ? []
    : many
      ? commonEnvironmentFields(preset, selected.map(visualKey), [])
      : environmentFields(preset, visualKey(active), []);
  if (!many && active?.kind === 'geometry' && active.geometry.primitive === 'ground')
    fields.push({ path: 'geometry.tiledTexture', label: '地面纹理', type: 'json', optional: true });
  if (active && selected.every((o) => o.kind === 'model' || o.kind === 'geometry'))
    fields.push({ path: 'followStackPriority', type: 'boolean', optional: true, label: '跟随堆叠优先级' });
  const render = (f: EnvironmentField) => {
    const values = selected.map((o) =>
      formatField(fieldValue(o as unknown as Record<string, unknown>, f.path), f.type),
    );
    const mixed = new Set(values).size > 1;
    const field = f.path === 'shadow.qualityPresetKey' ? { ...f, type: 'text' as const } : f;
    return (
      <div key={[...ids].join(',') + f.path + values.join('|')}>
        {mixed && <small>多个值</small>}
        <Property
          field={field}
          initial={mixed ? '' : values[0]}
          apply={(text) => {
            try {
              const parsed = parseField(field, text.trim());
              const next = structuredClone(rows);
              for (const item of next)
                if (ids.has(item.id)) {
                  assign(item as unknown as Record<string, unknown>, field.path.split('.'), parsed);
                  if (field.path === 'shadow.qualityPresetKey' && !parsed && 'shadow' in item) delete item.shadow;
                }
              commit(next);
            } catch (e) {
              setError(String(e));
            }
          }}
        />
      </div>
    );
  };
  const json = JSON.stringify(rows, null, 2);
  return (
    <div className="vo-editor">
      <div className="vo-bar">
        <select
          aria-label="视觉对象类型"
          value={kind}
          onChange={(e) => setKind(e.target.value as EnvironmentObjectKind)}
        >
          {Object.entries(labels).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        {kind !== 'model' && (
          <button type="button" onClick={() => add()}>
            ＋ 添加
          </button>
        )}
        <button type="button" disabled={!active} onClick={copy}>
          复制
        </button>
        <button
          type="button"
          disabled={subtree.size === rows.length}
          onClick={() =>
            commit(
              rows.filter((o) => !subtree.has(o.id)),
              [],
            )
          }
        >
          删除{subtree.size > ids.size ? '子树' : ''}
        </button>
      </div>
      {kind === 'model' && <ModelPicker choose={add} />}
      <div className="vo-tree" title="拖放到目标前排序，Ctrl 多选">
        {tree(null)}
      </div>
      {error && <div role="alert">{error}</div>}
      {active && (
        <>
          <small>{many ? '已选择 ' + selected.length + ' 项' : active.id}</small>
          <label>
            父节点
            <select value={active.parentId ?? ''} onChange={(e) => change({ parentId: e.target.value || null })}>
              <option value="">实体根节点</option>
              {rows
                .filter((o) => o.kind !== 'light' && !subtree.has(o.id))
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
            </select>
          </label>
          {selected.some((o) => o.kind === 'light' && o.light.primitive !== 'point') && (
            <small>此类光源会影响整个场景</small>
          )}
          {fields.filter((f) => !isLayoutField(f) && !f.path.startsWith('shadow.')).map(render)}
          {!many && active.kind === 'model' && (
            <Overrides key={active.id + JSON.stringify(active.materialOverrides)} item={active} apply={change} />
          )}
          {!many && active.kind === 'model' && (
            <ModelPicker choose={(path) => change({ modelPath: path.replace(/^\/+/, '') })} />
          )}
          {fields.some((f) => f.path.startsWith('shadow.')) && (
            <details>
              <summary>阴影</summary>
              {fields.filter((f) => f.path.startsWith('shadow.')).map(render)}
            </details>
          )}
        </>
      )}
      <details>
        <summary>{label} · JSON</summary>
        <textarea
          key={json}
          rows={7}
          defaultValue={json}
          onBlur={(e) => {
            try {
              const next = JSON.parse(e.target.value);
              if (e.target.value !== json) commit(next);
            } catch {
              setError('请输入合法 JSON');
            }
          }}
        />
      </details>
    </div>
  );
}
