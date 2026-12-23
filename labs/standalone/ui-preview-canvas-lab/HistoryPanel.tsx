import { useState } from 'react';
import type { UiDocumentStore } from '@/core/ui-document';
import { WindowPanel } from './Library';
export function HistoryPanel({ store, close }: { store: UiDocumentStore; close(): void }) {
  const [name, set] = useState(''),
    entries = store.timeline;
  return (
    <WindowPanel title={'操作历史 · ' + store.getDocument().name} close={close}>
      <div className="tools-bar">
        <button disabled={!store.canUndo} onClick={() => store.undo()}>
          撤销
        </button>
        <button disabled={!store.canRedo} onClick={() => store.redo()}>
          重做
        </button>
        <button disabled={!store.hasSaved || !store.dirty} onClick={() => store.restore()}>
          恢复保存版本
        </button>
        <input placeholder="临时快照名称" value={name} onChange={(e) => set(e.target.value)} />
        <button
          disabled={!name.trim() || store.checkpoints.includes(name.trim())}
          onClick={() => {
            store.pin(name.trim());
            set('');
          }}
        >
          创建快照
        </button>
      </div>
      <p>点击记录回到该状态。新编辑会清除后续记录，临时快照仅在本次会话可用。</p>
      {store.checkpoints.map((k) => (
        <button key={k} onClick={() => store.restore(k)}>
          恢复 · {k}
        </button>
      ))}
      {(store.blockedUndo || store.blockedRedo) && (
        <p role="alert">跨预设移动需两侧历史一致，请先撤销另一侧的后续编辑。若已分叉，可用快照恢复。</p>
      )}
      <div className="timeline">
        {entries.reverse().map((e) => (
          <button key={e.stateId} aria-pressed={e.current} onClick={() => store.goTo(e.stateId)}>
            <strong>
              {e.current ? '▶ ' : ''}
              {e.label}
              {e.saved ? ' · 已保存' : ''}
            </strong>
            <span>{e.ids.length} 个节点</span>
            <small>{e.ids.join('、')}</small>
          </button>
        ))}
      </div>
    </WindowPanel>
  );
}
