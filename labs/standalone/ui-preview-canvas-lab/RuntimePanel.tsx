import type { PreviewEditStore } from './PreviewEditStore';
import type { UiDocumentStore } from '@/core/ui-document';

import { startScripts } from '@/core/ui-script/registry';
import { ScriptRuntime, type Diagnostic } from '@/core/ui-script/runtime';
import { useEffect, useLayoutEffect, useState } from 'react';
import {
  lookup,
  listData,
  UiRuntimeTree,
  type UiDocument,
  type UiValues,
  type RuntimeView,
} from '@/core/ui-document';

export type Session = {
  scripts?: ScriptRuntime;
  diagnostics: Diagnostic[];
  tree: UiRuntimeTree;
  view: RuntimeView;
  source: UiDocument;
};
export function useLivePreview(
  doc: UiDocument | undefined,
  values: UiValues,
  surface: React.RefObject<HTMLElement | null>,
) {
  const [session, set] = useState<Session>();
  const [generation, restart] = useState(0);
  useLayoutEffect(() => {
    if (!doc) {
      set(undefined);
      return;
    }
    const tree = new UiRuntimeTree(doc, {}, true);
    let scripts: ScriptRuntime | undefined,
      disposed = false;
    const diagnostics: Diagnostic[] = [];
    const refresh = () => {
      if (!disposed) set({ tree, scripts, diagnostics, source: doc, view: tree.getSnapshot() });
    };
    const off = tree.subscribe(refresh);
    refresh();
    void startScripts(
      doc,
      tree,
      true,
      {},
      (d) => {
        if (d.level !== '跟踪') {
          diagnostics.unshift(d);
          diagnostics.length = Math.min(50, diagnostics.length);
          refresh();
        }
      },
      () => disposed,
    )
      .then((runtime) => {
        if (disposed) {
          runtime?.dispose();
          return;
        }
        scripts = runtime ?? new ScriptRuntime(tree);
        if (!runtime) {
          scripts.preview = true;
          scripts.mount([]);
        }
        if (surface.current)
          scripts.connect(surface.current, (e) => {
            const plane = e.target instanceof Element && e.target.closest('[data-ui-editor-mode]');
            return !plane || plane.getAttribute('data-ui-editor-mode') === 'edit';
          });
        refresh();
      })
      .catch((e) => {
        diagnostics.push({ level: '错误', id: '脚本', message: String(e), time: 0 });
        refresh();
      });
    return () => {
      disposed = true;
      scripts?.dispose();
      off();
      tree.dispose();
    };
  }, [doc, generation, surface]);
  const tree = session?.source === doc ? session?.tree : undefined;
  useLayoutEffect(() => {
    if (tree) {
      if (session?.scripts) session.scripts.update(values);
      else tree.update(values);
    }
  }, [tree, values, session?.scripts]);
  return { live: tree ? session : undefined, generation, reset: () => restart((g) => g + 1) };
}
export function PreviewData({ session, reset }: { session: Session; reset(): void }) {
  const {
    tree,
    view: { values, warnings },
  } = session;
  const [error, report] = useState('');
  const [draft, edit] = useState<string>();
  const sources = [
    ...new Set(
      Object.values(session.source.nodes)
        .map((n) => n.props.listSource)
        .filter((v): v is string => typeof v === 'string' && !!v && !v.startsWith('$')),
    ),
  ];
  const [source, pick] = useState('');
  const path = sources.includes(source) ? source : sources[0];
  const listNode = path ? Object.values(session.source.nodes).find((n) => n.props.listSource === path) : undefined;
  const listKey = String(listNode?.props.listKey || 'id');
  const sourceRows = listNode ? listData(lookup(values, path), listNode, true) : undefined;
  const rows = Array.isArray(sourceRows) ? sourceRows : [];
  function updateRows(next: unknown[]) {
    const ctx = { ...(session.scripts?.context ?? values), [path]: next };
    if (session.source.metadata?.runtime === 'dynamic-demo' && path === 'items') ctx.empty = !next.length;
    if (session.scripts) session.scripts.update(ctx);
    else tree.update(ctx);
    edit(undefined);
  }

  const [expanded, expand] = useState(false);
  let raw = '';
  if (expanded) {
    try {
      raw = JSON.stringify(session.scripts?.context ?? values, null, 2);
    } catch {
      raw = '当前输入包含循环引用，无法显示为 JSON';
    }
  }
  useEffect(() => {
    edit(undefined);
    report('');
  }, [tree]);
  function doAction(action: () => void) {
    try {
      action();
      report('');
    } catch (e) {
      report(String(e));
    }
  }
  return (
    <section className="live-panel">
      <header>
        <strong>模拟数据 · 仅本次预览有效</strong>
        <button onClick={reset}>重置预览</button>
      </header>

      {warnings.length > 0 && (
        <div role="alert">
          {warnings.map((m, i) => (
            <div key={i}>{m}</div>
          ))}
        </div>
      )}
      {error && <div role="alert">{error}</div>}
      {path && (
        <div className="live-actions">
          <select aria-label="模拟数组" value={path} onChange={(e) => pick(e.target.value)}>
            {sources.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <button
            onClick={() =>
              doAction(() => {
                let i = rows.length + 1;
                while (rows.some((r) => r?.[listKey] === 'mock-' + i)) i++;
                updateRows([
                  ...rows,
                  {
                    ...rows.at(-1),
                    name: '模拟条目 ' + i,
                    count: i,
                    enabled: true,
                    selected: false,
                    [listKey]: 'mock-' + i,
                  },
                ]);
              })
            }
          >
            追加一项
          </button>
          <button disabled={!rows.length} onClick={() => updateRows(rows.slice(0, -1))}>
            移除末项
          </button>
          <button disabled={!rows.length} onClick={() => updateRows([])}>
            清空数组
          </button>
        </div>
      )}
      <details open={expanded} onToggle={(e) => expand(e.currentTarget.open)}>
        <summary>模拟数据 · JSON</summary>
        <textarea
          rows={9}
          value={draft ?? raw}
          onChange={(e) => edit(e.target.value)}
          aria-label="运行时模拟数据"
        />
        <div className="live-actions">
          <button
            onClick={() =>
              doAction(() => {
                const v = JSON.parse(draft ?? raw);
                if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('需要 JSON 对象');
                if (session.scripts) session.scripts.update(v);
                else tree.update(v);
                edit(undefined);
              })
            }
          >
            应用数据
          </button>
          <button onClick={() => edit(undefined)}>放弃草稿</button>
        </div>
      </details>
    </section>
  );
}

export function PreviewFieldStatus({
  session,
  editor,
  nodes,
  path,
  binding,
}: {
  session: Session;
  editor: PreviewEditStore;
  nodes: UiDocument['nodes'][string][];
  path: string;
  binding?: string;
}) {
  const key = 'props.' + path.split('.')[0];
  const edited = nodes.filter((n) => editor.modified(n.id).includes(key));
  const sources = [
    ...new Set(
      nodes
        .map((n) => n.bindings?.['prop:' + path]?.source ?? n.bindings?.[binding ?? '']?.source)
        .filter(Boolean),
    ),
  ];
  const writers = [...new Set(nodes.map((n) => session.scripts?.lastWriter(n.id, path)).filter(Boolean))];
  if (!edited.length && !sources.length && !writers.length) return null;
  return (
    <div className="preview-field-status">
      {!!edited.length && (
        <button type="button" title="还原此属性" onClick={() => edited.forEach((n) => editor.reset(n.id, key))}>
          ● 已修改 ↶
        </button>
      )}
      {!!sources.length && <small title={'数据源变化后恢复绑定显示'}>绑定 · {sources.join('、')}</small>}
      {!!writers.length && <small title="最近写入此属性的脚本">TS · {writers.join('、')}</small>}
    </div>
  );
}
export function PreviewNode({
  session,
  selected,
  store,
  editor,
  refresh,
}: {
  session: Session;
  selected: string;
  store: UiDocumentStore;
  editor: PreviewEditStore;
  refresh(): void;
}) {
  const node = session.view.document.nodes[selected];
  const item = session.view.items.get(selected);
  const changes = editor.modified(selected);
  if (!node) return null;
  return (
    <section className="preview-node">
      <div>
        <strong>预览 · 临时修改</strong>
        {changes.length > 0 && (
          <button title={changes.join('\n')} onClick={() => editor.reset(selected)}>
            ↶ 还原 {changes.length} 项
          </button>
        )}
      </div>
      <small>
        {selected}
        {item && (
          <>
            {' '}
            · #{item.key} · 第 {item.index + 1} 项
          </>
        )}
      </small>
      {item && (
        <details>
          <summary>条目数据</summary>
          <pre>{describeItem(item.item)}</pre>
        </details>
      )}
      {session.source.nodes[selected] &&
        !session.source.nodes[selected].locked &&
        changes.some((k) => k === 'layout' || k === 'opacity') && (
          <button
            onClick={() => {
              store.updateNode(selected, '应用预览布局与透明度', (target) => {
                if (changes.includes('layout')) target.layout = structuredClone(node.layout);
                if (changes.includes('opacity')) target.opacity = node.opacity;
              });
              refresh();
            }}
          >
            应用布局和透明度到预设并重启
          </button>
        )}
    </section>
  );
}

function describeItem(item: unknown) {
  try {
    return JSON.stringify(item, null, 2);
  } catch {
    return '条目包含循环引用';
  }
}
