import { type UiNode, type UiDocumentStore } from '@/core/ui-document';
import { isFlow } from '@/core/ui-document/uiAutoLayout';
import { NumberField } from './Numeric';
import { convertFlow, modes, type Flow } from './conversion';
export const canConvertFlow = (node: UiNode) => ['group', 'panel'].includes(node.type) && node.childIds.length > 0;

export function FlowInspector({
  node,
  store,
  grid,
  managed,
  locked,
}: {
  node: UiNode;
  store: UiDocumentStore;
  grid: boolean;
  managed: boolean;
  locked: boolean;
}) {
  const container = canConvertFlow(node);
  if (!container && !managed) return null;
  const fields = {
    minWidth: '最小宽',
    minHeight: '最小高',
    preferredWidth: '期望宽',
    preferredHeight: '期望高',
    maxWidth: '最大宽',
    maxHeight: '最大高',
    ...(grid
      ? { colSpan: '跨列', rowSpan: '跨行' }
      : { growX: '水平弹性', growY: '垂直弹性', shrinkX: '水平收缩', shrinkY: '垂直收缩' }),
    marginLeft: '左外距',
    marginRight: '右外距',
    marginTop: '上外距',
    marginBottom: '下外距',
  };
  const set = (key: string, v: unknown) =>
    store.updateNode(node.id, '调整子项约束 · ' + key, (n) => {
      n.props[key] = v;
    });
  return (
    <fieldset disabled={locked} className="flow-settings">
      {container && (
        <label className="select-field">
          布局转换
          <select
            value=""
            onChange={(e) => {
              const mode = e.target.value as Flow;
              if (mode) store.mutate(modes[mode], (d) => convertFlow(d, d.nodes[node.id], mode));
            }}
          >
            <option value="">按当前外观转换…</option>
            {Object.entries(modes)
              .filter(([k]) => k !== 'free' || isFlow(node))
              .map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
          </select>
        </label>
      )}
      {managed && (
        <details>
          <summary>尺寸约束与外边距</summary>
          <p>期望值、上限为 0 时不覆盖。弹性和收缩由主轴决定。</p>
          <div className="control-grid">
            {Object.entries(fields).map(([key, label]) => (
              <NumberField
                key={key}
                label={label}
                value={Number(node.props[key] ?? (key.endsWith('Span') ? 1 : 0))}
                min={key.endsWith('Span') ? 1 : 0}
                onChange={(v) => set(key, v)}
              />
            ))}
          </div>
          <label className="select-field">
            自身对齐
            <select value={String(node.props.alignSelf ?? 'auto')} onChange={(e) => set('alignSelf', e.target.value)}>
              {Object.entries({ auto: '继承', start: '起点', center: '居中', end: '末尾', stretch: '拉伸' }).map(
                ([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ),
              )}
            </select>
          </label>
        </details>
      )}
    </fieldset>
  );
}
