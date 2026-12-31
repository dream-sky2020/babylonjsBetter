import { mounts, type UIScript } from '@/core/ui-script';
import { InspectorSection } from '@/core/ui/editor-kit';
import type { InspectorSections } from './SharedFields';
import { useState } from 'react';
import type { UiDocument, UiNode, UiDocumentStore, UiDefinition } from '@/core/ui-document';
import { NumberField } from './Numeric';
export function RuntimeFields({
  scripts,
  items,
  doc,
  node,
  store,
  definition,
  section,
  locked,
}: {
  scripts: Record<string, UIScript>;
  items?: ReadonlyMap<string, { listId: string }>;
  doc: UiDocument;
  node: UiNode;
  store: UiDocumentStore;
  definition?: UiDefinition;
  section: InspectorSections;
  locked: boolean;
}) {
  const [field, choose] = useState('');
  const p = node.props,
    list = ['panel', 'group'].includes(node.type);
  const set = (key: string, value: unknown) =>
    store.updateNode(node.id, '修改动态列表', (n) => {
      n.props[key] = value;
    });
  const inputs = (p.listInputs ?? {}) as Record<string, string>;
  const keys = new Set(Object.keys(inputs));
  if (list && p.listSource)
    for (const m of mounts(doc)) {
      if (!m.node || m.preview) continue;
      let id: string | null = m.node;
      while (id && id !== p.listTemplate) id = doc.nodes[id]?.parentId ?? null;
      if (!id) continue;
      for (const f of scripts[m.id]?.members ?? []) if (f.kind === 'input') keys.add(m.id + '.' + f.name);
    }
  const fields =
    definition?.fields.filter(
      (f) => !f.path.startsWith('list') && !definition.bindableFields?.some((b) => b.propertyPath === f.path),
    ) ?? [];
  const bind = (key: string, source: string) =>
    store.updateNode(node.id, '运行时条件与属性', (n) => {
      if (source) {
        n.bindings ??= {};
        n.bindings[key] = { source };
      } else delete n.bindings?.[key];
    });
  return (
    <>
      {list && (
        <InspectorSection
          title="动态列表"
          subtitle={p.listSource ? '已启用' : undefined}
          {...section('list', false)}
        >
          <fieldset className="runtime-fields" disabled={locked}>
            <p className="hint">指定数组路径后，预览会按每行数据复制一个直接子节点及其后代。留空关闭。</p>
            <label className="text-field">
              数组来源
              <input
                placeholder="player.inventory"
                list="script-fields"
                value={String(p.listSource ?? '')}
                onChange={(e) => {
                  const source = e.target.value;
                  store.updateNode(node.id, '设置列表来源', (n) => {
                    n.props.listSource = source;
                    if (source && !n.props.listTemplate) n.props.listTemplate = n.childIds[0] ?? '';
                  });
                }}
              />
            </label>
            {Boolean(p.listSource) && (
              <>
                <label className="select-field">
                  条目节点
                  <select
                    value={String(p.listTemplate ?? '')}
                    onChange={(e) => set('listTemplate', e.target.value)}
                  >
                    <option value="">选择子节点</option>
                    {(doc.nodes[node.id]?.childIds ?? node.childIds)
                      .filter((id) => doc.nodes[id] && items?.get(id)?.listId !== node.id)
                      .map((id) => (
                        <option key={id} value={id}>
                          {doc.nodes[id].name} · {id}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="text-field">
                  唯一字段
                  <input value={String(p.listKey ?? 'id')} onChange={(e) => set('listKey', e.target.value)} />
                </label>
                {keys.size > 0 && (
                  <details open>
                    <summary>条目输入映射</summary>
                    <p className="hint">填写 $item、$item.字段、$index、$key 或外部数据路径。</p>
                    {[...keys].map((k) => (
                      <label key={k} className="text-field">
                        <span>{k}</span>
                        <input
                          list="script-fields"
                          placeholder={
                            ['item', 'index', 'key'].includes(k.split('.')[1]) ? '$' + k.split('.')[1] : '输入路径'
                          }
                          value={inputs[k] ?? ''}
                          onChange={(e) => {
                            const next = { ...inputs };
                            const path = e.target.value.trim();
                            if (path) next[k] = path;
                            else delete next[k];
                            set('listInputs', next);
                          }}
                        />
                      </label>
                    ))}
                  </details>
                )}
                <NumberField
                  label="无数据时模拟数量"
                  value={Number(p.listPreviewCount ?? 0)}
                  min={0}
                  max={100}
                  onChange={(v) => set('listPreviewCount', Math.floor(v))}
                />
                <label className="checkbox-field">
                  <input
                    type="checkbox"
                    checked={!!p.listHideEmpty}
                    onChange={(e) => set('listHideEmpty', e.target.checked)}
                  />
                  空列表隐藏容器
                </label>
                <p className="hint">
                  建议启用横排、竖排或网格。条目文字绑定 $item.name，动作可填
                  use:&#123;$key&#125;。预览中的运行时面板可修改数组。
                </p>
              </>
            )}
          </fieldset>
        </InspectorSection>
      )}
      <InspectorSection title="条件与属性绑定" {...section('conditions', false)}>
        <fieldset className="runtime-fields" disabled={locked}>
          <p className="hint">填写布尔字段路径，如 player.ready 或 $item.enabled。留空使用静态设置。</p>
          {Object.entries({ visible: '显示条件', enabled: '交互条件' }).map(([key, label]) => (
            <label key={key} className="text-field">
              {label}
              <input
                list="script-fields"
                value={node.bindings?.[key]?.source ?? ''}
                onChange={(e) => bind(key, e.target.value)}
              />
            </label>
          ))}
          <label className="select-field">
            其他属性
            <select value={field} onChange={(e) => choose(e.target.value)}>
              <option value="">选择要绑定的属性</option>
              {fields.map((f) => (
                <option key={f.path} value={f.path}>
                  {f.label} · {f.path}
                </option>
              ))}
            </select>
          </label>
          {[
            ...new Set([
              ...Object.keys(node.bindings ?? {}).filter((k) => k.startsWith('prop:')),
              ...(field ? ['prop:' + field] : []),
            ]),
          ].map((k) => (
            <label key={k} className="text-field">
              {k.slice(5)}
              <input
                list="script-fields"
                placeholder="$item.color"
                value={node.bindings?.[k]?.source ?? ''}
                onChange={(e) => bind(k, e.target.value)}
              />
            </label>
          ))}
        </fieldset>
      </InspectorSection>
    </>
  );
}
