import { InspectorSection } from '@/core/ui/editor-kit';
import type { InspectorSections } from './SharedFields';
import { useState } from 'react';
import type { UiDocument, UiNode, UiDocumentStore, UiDefinition } from '@/core/ui-document';
import { NumberField } from './Numeric';
export function RuntimeFields({
  doc,
  node,
  store,
  definition,
  section,
  locked,
}: {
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
        <InspectorSection title="动态列表" subtitle={p.listSource ? '已启用' : undefined} {...section('list', false)}>
          <fieldset className="runtime-fields" disabled={locked}>
            <p className="hint">指定数组路径后，预览会按每行数据复制一个直接子节点及其后代。留空关闭。</p>
            <label className="text-field">
              数组来源
              <input
                placeholder="player.inventory"
                list="script-fields" value={String(p.listSource ?? '')}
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
                  <select value={String(p.listTemplate ?? '')} onChange={(e) => set('listTemplate', e.target.value)}>
                    <option value="">选择子节点</option>
                    {node.childIds.map((id) => (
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
              <input list="script-fields" value={node.bindings?.[key]?.source ?? ''} onChange={(e) => bind(key, e.target.value)} />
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
                list="script-fields" placeholder="$item.color"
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
