import { useState } from 'react';
import type { UiDocumentStore } from '@/core/ui-document';
import { arrange, labels, type Operation } from './precision';
import { WindowPanel } from './Library';
export function Arrangement({ store, ids, close }: { store: UiDocumentStore; ids: string[]; close(): void }) {
  const [target, set] = useState(ids.length === 1 ? 'parent' : 'selection'),
    [gap, space] = useState(8),
    [cols, columns] = useState(3),
    [key, choose] = useState(ids.at(-1));
  const doc = store.getDocument();
  return (
    <WindowPanel title="对齐与分布" close={close}>
      <div className="tools-bar">
        对齐到
        <select value={target} onChange={(e) => set(e.target.value)}>
          {Object.entries({
            selection: '选区',
            parent: '各自父级',
            canvas: '画布',
            safe: '安全区',
            key: '关键节点',
          }).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        {target === 'key' && (
          <select value={key} onChange={(e) => choose(e.target.value)}>
            {ids.map((id) => (
              <option key={id} value={id}>
                {doc.nodes[id]?.name}
              </option>
            ))}
          </select>
        )}
        间距
        <input type="number" value={gap} onChange={(e) => space(+e.target.value)} />
        列数
        <input type="number" min={1} value={cols} onChange={(e) => columns(Math.max(1, Math.floor(+e.target.value)))} />
      </div>
      <p>等尺寸使用关键节点或最大值。分布保持选区范围，跳过锁定、自动排列项和已选祖先下的节点。</p>
      <div className="precision-grid">
        {(Object.keys(labels) as Operation[]).map((op, i) => (
          <button
            key={op}
            disabled={i >= 6 && ids.length < 2}
            onClick={() => {
              store.mutate(labels[op], (d) => arrange(d, ids, op, target, gap, cols, key));
              close();
            }}
          >
            {labels[op]}
          </button>
        ))}
      </div>
    </WindowPanel>
  );
}
