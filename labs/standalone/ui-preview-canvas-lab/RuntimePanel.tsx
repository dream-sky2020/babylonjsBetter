import type { UiDocumentStore } from '@/core/ui-document';
import { mounts } from '@/core/ui-script';
import { startScripts } from '@/core/ui-script/registry';
import type { ScriptRuntime, Diagnostic } from '@/core/ui-script/runtime';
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
    if (mounts(doc).length)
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
          scripts = runtime;
          if (surface.current) scripts?.connect(surface.current);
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
export function RuntimePanel({
  selected,
  select,
  session,
  reset,
  store,
  refresh,
}: {
  selected: string;
  select: (id: string) => void;
  session: Session;
  reset(): void;
  store: UiDocumentStore;
  refresh: () => void;
}) {
  const { tree, view } = session,
    { document: doc, values, items, warnings } = view;
  const [error, report] = useState(''),
    [kind, choose] = useState('label');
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
    const ctx = { ...values, [path]: next };
    if (session.source.metadata?.runtime === 'dynamic-demo' && path === 'items') ctx.empty = !next.length;
    tree.update(ctx);
    edit(undefined);
  }

  const n = doc.nodes[selected],
    item = items.get(selected);
  const [expanded, expand] = useState(false);
  let raw = '';
  if (expanded) {
    try {
      raw = JSON.stringify(values, null, 2);
    } catch {
      raw = '当前输入包含循环引用，无法显示为 JSON';
    }
  }
  useEffect(() => {
    edit(undefined);
    select('');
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
  function nextId() {
    let i = 1;
    while (tree.hasNode('debug-' + i)) i++;
    return 'debug-' + i;
  }
  function row(id: string, depth: number): React.ReactNode {
    const n = doc.nodes[id],
      s = items.get(id);
    return (
      <div key={id}>
        <button
          type="button"
          title={id}
          style={{ paddingLeft: 8 + depth * 13 }}
          aria-pressed={selected === id}
          onClick={() => select(selected === id ? '' : id)}
        >
          <span>
            {n.visible ? '' : '隐藏 · '}
            {n.name}
          </span>{' '}
          <small>{s ? '#' + s.key : n.type}</small>
        </button>
        {n.childIds.map((k) => row(k, depth + 1))}
      </div>
    );
  }
  return (
    <section className="live-panel">
      <header>
        <strong>运行时 · {Object.keys(doc.nodes).length} 节点</strong>
        <button onClick={reset}>重置预览</button>
      </header>
      <small>仅本次预览生效。点击节点再次取消选择。</small>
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
                tree.update(v);
                edit(undefined);
              })
            }
          >
            应用数据
          </button>
          <button onClick={() => edit(undefined)}>放弃草稿</button>
        </div>
      </details>
      <strong>{n?.name ?? '画布根节点'}</strong>
      {n && !item && (
        <div key={selected}>
          <label>
            透明度{' '}
            <input
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={n.opacity}
              onChange={(e) =>
                doAction(() => tree.writeField(n.id, 'opacity', Math.max(0, Math.min(1, Number(e.target.value)))))
              }
            />
          </label>
          {Object.entries(
            n.layout.mode === 'absolute'
              ? { x: n.layout.x, y: n.layout.y, width: n.layout.width, height: n.layout.height }
              : {
                  x: n.layout.anchoredPosition.x,
                  y: n.layout.anchoredPosition.y,
                  width: n.layout.sizeDelta.x,
                  height: n.layout.sizeDelta.y,
                },
          ).map(([key, v]) => (
            <label key={key}>
              {key}{' '}
              <input
                type="number"
                value={v}
                onChange={(e) =>
                  doAction(() => {
                    const l = structuredClone(n.layout),
                      num = Number(e.target.value);
                    if (l.mode === 'absolute') Object.assign(l, { [key]: num });
                    else if (key === 'x' || key === 'y') l.anchoredPosition[key] = num;
                    else l.sizeDelta[key === 'width' ? 'x' : 'y'] = num;
                    tree.setLayout(n.id, l);
                  })
                }
              />
            </label>
          ))}
          {session.source.nodes[n.id] && !session.source.nodes[n.id].locked && (
            <button
              onClick={() =>
                doAction(() => {
                  store.updateNode(n.id, '应用预览布局与透明度', (target) => {
                    target.layout = structuredClone(n.layout);
                    target.opacity = n.opacity;
                  });
                  refresh();
                })
              }
            >
              应用布局和透明度到预设并重启
            </button>
          )}
        </div>
      )}
      {item ? (
        <>
          <small>
            数组生成 · {item.sourceId} · 第 {item.index + 1} 项
          </small>
          <pre>{JSON.stringify(item.item, null, 2)}</pre>
          <small>修改模拟数据中的数组来调整该条目。</small>
        </>
      ) : (
        <>
          <div className="live-actions">
            <select aria-label="新增类型" value={kind} onChange={(e) => choose(e.target.value)}>
              {Object.entries({
                label: '文本',
                button: '按钮',
                panel: '面板',
                group: '容器',
                'resource-bar': '资源条',
              }).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <button
              onClick={() =>
                doAction(() => {
                  const id = nextId();
                  tree.createNode({
                    type: kind,
                    id,
                    name: '测试 ' + id,
                    parentId: n?.id ?? null,
                    props: { content: id, fill: '#253e56', textColor: '#f5d477' },
                    layout: { mode: 'absolute', x: 16, y: 16, width: 160, height: 48, zIndex: 10 },
                  });
                })
              }
            >
              新增子节点
            </button>
            {n && (
              <>
                <button onClick={() => doAction(() => tree.writeField(n.id, 'visible', !n.visible))}>
                  {n.visible ? '隐藏' : '显示'}
                </button>
                <button
                  onClick={() =>
                    doAction(() =>
                      tree.writeField(n.id, 'interactable', n.props.interactable === false, 'enabled'),
                    )
                  }
                >
                  {n.props.interactable === false ? '启用' : '禁用'}
                </button>
                <button
                  onClick={() =>
                    doAction(() => {
                      const id = nextId();
                      tree.cloneSubtree(n.id, { id });
                      select(id);
                    })
                  }
                >
                  复制子树
                </button>
                <button onClick={() => doAction(() => tree.setSiblingIndex(n.id, 0))}>移至首位</button>
                <button
                  onClick={() =>
                    doAction(() => {
                      tree.removeNode(n.id);
                      select('');
                    })
                  }
                >
                  删除节点
                </button>
              </>
            )}
          </div>
        </>
      )}
      <div className="live-tree">{doc.rootIds.map((id) => row(id, 0))}</div>
    </section>
  );
}
