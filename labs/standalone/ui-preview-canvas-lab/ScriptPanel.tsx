import { lazy, Suspense, useEffect, useState } from 'react';
import type { UiDocumentStore, UiDocument, UiNode } from '@/core/ui-document';
import { mounts, UIPreviewScript, type Mount, type Member, type UIScript } from '@/core/ui-script';
import { fields } from '@/core/ui-script/runtime';
import { invalidateScripts, scriptFiles, loadScript } from '@/core/ui-script/registry';
import { PreviewData, type Session } from './RuntimePanel';
import './scripts.css';

const Code = lazy(() => import('./ScriptCode'));
export type ScriptOptions = {
  info: Record<string, UIScript>;
  reload: () => void;
  doc: UiDocument;
  store: UiDocumentStore;
  selected?: UiNode;
  live?: Session;
  refresh: () => void;
  onPause: (paused: boolean) => void;
  restart: () => void;
  play: () => void;
  running: boolean;
  multi: boolean;
};
type Meta = Record<string, Record<string, { line: number; type: string; choices?: string[] }>>;
async function request(file = '', body?: object, inspect = false) {
  const res = await fetch(
    '/api/ui-scripts' + (file ? '?file=' + encodeURIComponent(file) + (inspect ? '&inspect=1' : '') : ''),
    body
      ? {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : undefined,
  );
  const result = await res.json();
  if (!res.ok) throw Error(result.error);
  return result;
}
function display(v: unknown) {
  if (typeof v === 'function') return 'ƒ ' + v.name;
  try {
    return JSON.stringify(v)?.slice(0, 140) ?? '未设置';
  } catch {
    return '[引用]';
  }
}
function Field({ value, change, member }: { member?: Member; value: unknown; change: (v: unknown) => void }) {
  const [error, setError] = useState(false);
  let text: string;
  try {
    text = typeof value === 'string' ? value : (JSON.stringify(value) ?? '');
  } catch {
    return <code>外部引用</code>;
  }
  if (typeof value === 'number')
    return (
      <input
        key={value}
        type="number"
        defaultValue={value}
        min={member?.min}
        max={member?.max}
        step={member?.step ?? 'any'}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const input = e.currentTarget;
          if (!input.validity.valid || !Number.isFinite(input.valueAsNumber)) {
            input.value = String(value);
            return;
          }
          if (input.valueAsNumber !== value) change(input.valueAsNumber);
        }}
      />
    );
  if (typeof value === 'boolean')
    return <input type="checkbox" checked={value} onChange={(e) => change(e.target.checked)} />;
  return (
    <input
      key={text}
      aria-invalid={error}
      defaultValue={text}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
      onBlur={(e) => {
        try {
          const raw = e.target.value;
          if (raw === e.target.defaultValue) return;
          change(typeof value === 'string' ? raw : JSON.parse(raw));
          setError(false);
        } catch {
          setError(true);
        }
      }}
    />
  );
}
function componentLogic(type: string) {
  if (type.startsWith('combat-')) return 'combat/hud.logic.ts';
  if (['dialogue-actions', 'dialogue-box', 'nameplate', 'portrait', 'icon', 'text'].includes(type))
    return 'dialogue/dialogue.logic.ts';
  if (['toggle', 'radio', 'scrollbar', 'slider', 'input', 'dropdown', 'number-input', 'click-area'].includes(type))
    return 'shared/controls.logic.ts';
  const sources: Record<string, string> = {
    button: 'shared/fields.logic.ts',
    'input-hints': 'hud/hints.logic.ts',
    'lab-save-list': 'save/save.logic.ts',
    'message-list': 'shared/fields.logic.ts',
    'dungeon-minimap': 'hud/minimap.logic.ts',
  };
  return sources[type];
}
type Issue = { nodeId: string; message: string };
export function useScriptWorkspace(
  { info, reload, doc, store, selected, live, refresh, restart, play, running, onPause }: ScriptOptions,
  issues: Issue[],
  onIssueSelect: (issue: Issue) => void,
) {
  const helper = selected && componentLogic(selected.type);
  const rt = live?.scripts,
    list = rt?.instances.mounts() ?? mounts(doc);
  const [tab, setTab] = useState('');
  const [files, setFiles] = useState(scriptFiles);
  const [meta, setMeta] = useState<Meta>({});
  const [version, bump] = useState(0);
  const [message, msg] = useState('');
  const [file, setFile] = useState('');
  const [symbol, setSymbol] = useState('');
  const [drafts, setDrafts] = useState<Record<string, { base: string | null; code: string }>>({});
  const draft = drafts[file];
  const [busy, setBusy] = useState(false);
  const [wide, expand] = useState(false);
  const [, tick] = useState(0);
  const [source, setSource] = useState('');
  const [adding, setAdding] = useState('');
  const [preview, setPreview] = useState(false);
  const target = preview ? '$preview' : adding === 'root' ? '' : (selected?.id ?? '');
  const [height, setHeight] = useState(310);
  useEffect(() => {
    setAdding('');
    setPreview(false);
  }, [doc.presetKey, selected?.id, running]);
  const [alias, setAlias] = useState('');
  const paths = JSON.stringify([...new Set(mounts(doc).map((m) => m.source))]);
  useEffect(() => {
    let active = true;
    if (import.meta.env.DEV)
      request()
        .then((r) => {
          if (active) setFiles(r.files);
        })
        .catch((e) => msg(String(e)));
    if (import.meta.env.DEV)
      for (const path of JSON.parse(paths) as string[]) {
        request(path, undefined, true)
          .then((r) => {
            if (active) setMeta((old) => ({ ...old, [path]: r.members }));
          })
          .catch((e) => {
            if (active) msg(String(e));
          });
      }
    return () => {
      active = false;
    };
  }, [paths, version]);
  useEffect(() => {
    if (!rt) return;
    const interval = setInterval(() => tick((t) => t + 1), 300);
    return () => clearInterval(interval);
  }, [rt]);
  function edit(fn: (entries: Mount[]) => void) {
    store.mutate('修改 UI 脚本挂载', (d) => {
      const entries = mounts(d);
      fn(entries);
      (d.metadata ??= {}).scripts = entries;
    });
    refresh();
  }
  function patch(id: string, props: Partial<Mount>) {
    edit((entries) => Object.assign(entries.find((m) => m.id === id)!, props));
  }
  async function open(path: string, member = '', fromDisk = false) {
    try {
      if (fromDisk || !drafts[path]) {
        const { code } = await request(path);
        setDrafts((d) => (!fromDisk && d[path] ? d : { ...d, [path]: { base: code, code } }));
        if (fromDisk) {
          invalidateScripts();
          reload();
          bump((v) => v + 1);
          if (live) restart();
        }
      }
      setFile(path);
      setSymbol(meta[path]?.[member]?.line ? '#' + meta[path][member].line : member);
      setTab('源码');
      msg('');
    } catch (e) {
      msg(String(e));
    }
  }
  function create() {
    const path = prompt('脚本路径（相对于 scripts/）', 'shared/NewScript.ts');
    if (!path) return;
    if (!/^(?:[\w-]+\/)*[a-zA-Z_]\w*\.ts$/.test(path) || files.includes(path) || drafts[path])
      return msg('文件名无效或已经存在');
    const name = path.split('/').pop()!.slice(0, -3);
    const code =
      target === '$preview'
        ? "import { UIPreviewScript, Action } from '@/core/ui-script'\n\nexport default class " +
          name +
          " extends UIPreviewScript {\n  onPrepare() { this.provideInputs({}) }\n  @Action() test() { this.warn('测试') }\n}\n"
        : "import { UIScript, State, Action, Expose } from '@/core/ui-script'\n\nexport default class " +
          name +
          ' extends UIScript {\n  @State() count = 0\n  @Expose() @Action() increment() { this.count++ }\n}\n';
    setDrafts((d) => ({ ...d, [path]: { base: null, code } }));
    setFile(path);
    setSymbol('');
    setTab('源码');
    msg('保存源码后即可挂载');
  }
  async function save() {
    if (!draft || busy) return;
    setBusy(true);
    try {
      await request(file, draft);
      setDrafts((d) => ({ ...d, [file]: { ...d[file], base: draft.code } }));
      if (!file.endsWith('.logic.ts')) {
        setSource(file);
        setFiles((prev) => (prev.includes(file) ? prev : [...prev, file]));
      }
      invalidateScripts();
      reload();
      bump((v) => v + 1);
      msg('已保存 ' + file);
      if (live) restart();
    } catch (e) {
      msg(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function attach() {
    if (!source || !alias.match(/^[a-zA-Z_]\w*$/) || list.some((m) => m.id === alias))
      return msg('选择脚本，填写唯一的英文实例名');
    try {
      const type = await loadScript(source);
      if (type.prototype instanceof UIPreviewScript !== (target === '$preview'))
        return msg('预览脚本应挂载在预览环境，普通脚本请选择预设或节点');
    } catch (e) {
      return msg(String(e));
    }
    edit((entries) =>
      entries.push({
        source,
        id: alias,
        ...(target === '$preview' ? { preview: true } : target ? { node: target } : {}),
      }),
    );
    msg('已挂载，请保存当前预设');
    setAlias('');
    setAdding('');
    setSource('');
  }
  function jump(path: string, action: boolean) {
    const [id, name] = path.split('.');
    const mount = list.find((m) => m.id === id);
    if (!mount) return msg('该字段来自外部上下文或列表条目');
    const member = (rt?.scripts.get(id) ?? info[id])?.members.find((f) =>
      action ? f.kind === 'action' && (f.alias ?? f.name) === name : f.kind !== 'action' && f.name === name,
    );
    void open(mount.source, member?.name ?? path);
  }
  function setAction(action: string) {
    if (!selected) return;
    store.updateNode(selected.id, '关联脚本方法', (n) => {
      n.props.action = action;
    });
    refresh();
  }
  const dirty = Object.values(drafts).some((d) => d.base !== d.code);

  useEffect(() => {
    if (!dirty) return;
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty]);
  useEffect(() => {
    if (tab === '源码')
      document
        .querySelector('.file-tabs [data-current=true]')
        ?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }, [file, tab]);
  const copy = (
    <button
      onClick={() => {
        const lines = [
          "const layer = await ui.open({ id: '" +
            doc.presetKey +
            "', presetKey: '" +
            doc.presetKey +
            "', inputs: {",
        ];
        for (const m of list.filter((m) => !m.preview && m.enabled !== false))
          for (const f of info[m.id]?.members ?? []) if (f.kind === 'input') lines.push('  ' + f.name + ',');
        lines.push('} })');
        for (const m of list.filter((m) => !m.preview && m.enabled !== false))
          for (const f of info[m.id]?.members ?? []) {
            if (f.kind === 'event')
              lines.push("layer.on('" + m.id + '.' + f.name + "', value => console.log(value))");
            if (f.kind === 'expose')
              lines.push(
                "// layer.call('" + m.id + '.' + f.name + "')  " + (meta[m.source]?.[f.name]?.type ?? ''),
              );
          }
        void navigator.clipboard
          .writeText(lines.join('\n'))
          .then(() => msg('已复制接入示例'))
          .catch(() => msg(lines.join('\n')));
      }}
    >
      复制接入示例
    </button>
  );
  const groups: Record<string, string> = {
    property: '脚本参数',
    node: '节点引用',
    script: '脚本引用',
    action: '交互动作',
    input: '外部输入',
    expose: '公开方法',
    event: '输出事件',
    computed: '计算属性',
    state: '运行状态',
  };
  const inspect = (global: boolean) => {
    const node = global ? undefined : selected;
    const scope = node ? 'node' : 'root';
    const instance = node && rt?.instances.forNode(node.id);
    const local = list.filter((m) =>
      node ? (instance ? rt?.scripts.get(m.id)?.instance === instance : m.node === node.id) : !m.node,
    );
    return (
      <section
        className="script-inspector"
        key={doc.presetKey + scope + (node?.id ?? '')}
        onKeyDown={(e) => {
          if ((e.target as Element).matches('input,select')) e.stopPropagation();
        }}
      >
        {(!node || running) && (
          <header className="script-identity">
            <small>{running ? '运行时检查' : '界面预设'}</small>
            <strong>{node?.name ?? doc.name}</strong>
            <code>{node?.id ?? doc.presetKey}</code>
            {instance && (
              <>
                <span>
                  实例 {instance.id} · 来源 {instance.sourceId}
                </span>
                {instance.row && (
                  <span>
                    条目键 {instance.row.key} · 索引 {instance.row.index}
                  </span>
                )}
              </>
            )}
            {!node && (
              <span>
                {doc.canvas.width} × {doc.canvas.height}　·　
                {Object.keys(live?.view.document.nodes ?? doc.nodes).length} 个节点
              </span>
            )}
          </header>
        )}
        <div className="script-title">
          <strong>
            {node ? '节点脚本' : '预设脚本'} · {local.length}
          </strong>
          {!node
            ? copy
            : helper && (
                <button title={helper} onClick={() => void open(helper)}>
                  组件逻辑 ↗
                </button>
              )}
        </div>
        {node && (
          <div className="script-links">
            {Object.entries({
              ...Object.fromEntries(Object.entries(node.bindings ?? {}).map(([k, b]) => [k, b.source])),
              action: node.props.action,
              list: node.props.listSource,
            }).map(
              ([key, path]) =>
                typeof path === 'string' &&
                path && (
                  <div key={key} className="script-line">
                    <small>{key}</small>
                    <button onClick={() => jump(path, key === 'action')}>{path} ↗</button>
                  </div>
                ),
            )}
            {!running && 'action' in node.props && (
              <select aria-label="关联脚本动作" value="" onChange={(e) => setAction(e.target.value)}>
                <option value="" disabled>
                  关联脚本动作…
                </option>
                {list
                  .filter((m) => !m.preview && m.enabled !== false)
                  .flatMap((m) =>
                    info[m.id]?.members
                      .filter((f) => f.kind === 'action')
                      .map((f) => {
                        const id = m.id + '.' + (f.alias ?? f.name);
                        return <option key={id}>{id}</option>;
                      }),
                  )}
              </select>
            )}
          </div>
        )}
        {local.map((m) => {
          const s = rt?.scripts.get(m.id) ?? info[m.id],
            active = rt?.scripts.has(m.id);
          return (
            <details
              open
              className="script-card"
              key={m.id}
              data-preview={!!m.preview}
              data-enabled={m.enabled !== false}
            >
              <summary>
                <input
                  type="checkbox"
                  aria-label={'启用 ' + m.id}
                  disabled={running}
                  checked={m.enabled !== false}
                  onChange={() => patch(m.id, { enabled: m.enabled === false })}
                />
                <b>TS</b>
                <button
                  className="script-name"
                  title={m.source}
                  onClick={(e) => {
                    e.preventDefault();
                    void open(m.source);
                  }}
                >
                  {m.source.split('/').pop()}
                </button>
                <small>{m.preview ? '仅预览' : active ? '运行中' : m.enabled === false ? '已禁用' : m.id}</small>
                <select
                  className="script-menu"
                  aria-label={m.id + ' 脚本菜单'}
                  value=""
                  onChange={(e) => {
                    const cmd = e.target.value;
                    if (cmd === 'open') void open(m.source);
                    if (cmd === 'reset') patch(m.id, { properties: {}, references: {} });
                    if (cmd === 'copy') {
                      let i = 2;
                      while (list.some((x) => x.id === m.id + i)) i++;
                      edit((entries) => entries.push({ ...structuredClone(m), id: m.id + i }));
                    }
                    if (cmd === 'remove')
                      edit((entries) =>
                        entries.splice(
                          entries.findIndex((x) => x.id === m.id),
                          1,
                        ),
                      );
                  }}
                >
                  <option disabled value="">
                    ⋮
                  </option>
                  <option value="open">打开源文件</option>
                  {!running && (
                    <>
                      <option value="reset">重置参数与引用</option>
                      <option value="copy">复制实例</option>
                      <option value="remove">移除挂载</option>
                    </>
                  )}
                </select>
              </summary>
              <div className="script-line">
                <small>实例</small>
                <code>{m.id}</code>
              </div>
              {!s && <small>正在载入脚本，若加载失败请查看问题栏</small>}
              {s &&
                Object.entries(groups).map(([kind, label]) => {
                  const members = s.members.filter((f) => f.kind === kind);
                  if (!members.length || (running && (!active || kind === 'node' || kind === 'script')))
                    return null;
                  return (
                    <details
                      className="member-group"
                      key={kind}
                      open={
                        ['property', 'node', 'script'].includes(kind) ||
                        (!!active && ['action', 'state', 'computed'].includes(kind))
                      }
                    >
                      <summary>
                        {label}
                        <small>{members.length}</small>
                      </summary>
                      {members.map((f) => {
                        const key = m.id + '.' + (f.kind === 'action' ? (f.alias ?? f.name) : f.name);
                        const value = active
                          ? live?.view.values[key]
                          : f.kind === 'computed'
                            ? undefined
                            : (m.properties?.[f.name] ?? fields(s)[f.name]);
                        const description = meta[m.source]?.[f.name];
                        const ref = f.kind === 'node' || f.kind === 'script';
                        const method = f.kind === 'action' || f.kind === 'expose';

                        return (
                          <div
                            key={f.kind + key}
                            className="script-line member"
                            data-kind={f.kind}
                            onDragOver={(e) => {
                              if (
                                !running &&
                                ref &&
                                e.dataTransfer.types.includes('application/x-editor-objects')
                              ) {
                                e.preventDefault();
                                e.dataTransfer.dropEffect = 'move';
                              }
                            }}
                            onDrop={(e) => {
                              if (running || !ref) return;
                              e.preventDefault();
                              try {
                                const ids: string[] = JSON.parse(
                                  e.dataTransfer.getData('application/x-editor-objects'),
                                );
                                const refs =
                                  f.kind === 'node'
                                    ? ids
                                    : list.filter((x) => x.node && ids.includes(x.node)).map((x) => x.id);
                                if (!refs.length || refs.some((id) => f.kind === 'node' && !doc.nodes[id]))
                                  return msg('未找到有效引用');
                                patch(m.id, {
                                  references: {
                                    ...m.references,
                                    [f.name]: Array.isArray(fields(s)[f.name]) ? refs : refs[0],
                                  },
                                });
                              } catch {
                                msg('请从对象层级拖入节点');
                              }
                            }}
                          >
                            <button
                              title={'跳转 ' + key + ' ' + (description?.type ?? '')}
                              onClick={() => void open(m.source, f.name)}
                            >
                              {f.label ?? f.name}
                            </button>
                            {ref &&
                              !running &&
                              (Array.isArray(fields(s)[f.name]) ? (
                                <Field
                                  value={m.references?.[f.name] ?? []}
                                  change={(v) =>
                                    patch(m.id, { references: { ...m.references, [f.name]: v as string[] } })
                                  }
                                />
                              ) : (
                                <select
                                  value={String(m.references?.[f.name] ?? '')}
                                  onChange={(e) =>
                                    patch(m.id, { references: { ...m.references, [f.name]: e.target.value } })
                                  }
                                >
                                  <option value="">未设置</option>
                                  {(f.kind === 'node' ? Object.values(doc.nodes) : list).map((n) => (
                                    <option key={n.id} value={n.id}>
                                      {'name' in n ? n.name + ' · ' : ''}
                                      {n.id}
                                    </option>
                                  ))}
                                </select>
                              ))}
                            {f.kind === 'property' && active && (
                              <button
                                onClick={() =>
                                  patch(m.id, {
                                    properties: { ...m.properties, [f.name]: structuredClone(value) },
                                  })
                                }
                              >
                                写回
                              </button>
                            )}
                            {!active && !ref && f.kind !== 'property' && description && (
                              <small>{description.type}</small>
                            )}
                            {f.kind === 'property' &&
                              !running &&
                              (description?.choices ? (
                                <select
                                  value={String(value)}
                                  onChange={(e) =>
                                    patch(m.id, { properties: { ...m.properties, [f.name]: e.target.value } })
                                  }
                                >
                                  {description.choices.map((v) => (
                                    <option key={v}>{v}</option>
                                  ))}
                                </select>
                              ) : (
                                <Field
                                  member={f}
                                  value={value}
                                  change={(v) => patch(m.id, { properties: { ...m.properties, [f.name]: v } })}
                                />
                              ))}
                            {f.kind === 'action' && selected && !global && !running && (
                              <button onClick={() => setAction(key)}>关联点击</button>
                            )}
                            {method && active && (
                              <button
                                onClick={() => {
                                  try {
                                    const args = (fields(s)[f.name] as Function).length
                                      ? prompt('参数（JSON 数组）', '[]')
                                      : '[]';
                                    if (args) rt?.run(m.id, f.name, JSON.parse(args));
                                  } catch (e) {
                                    msg(String(e));
                                  }
                                }}
                              >
                                调用
                              </button>
                            )}
                            {active &&
                            ['state', 'property', 'input'].includes(f.kind) &&
                            typeof fields(s)[f.name] !== 'function' ? (
                              <Field
                                member={f}
                                value={value}
                                change={(v) => {
                                  fields(s)[f.name] = v;
                                }}
                              />
                            ) : (
                              (active || !description) &&
                              !method &&
                              !ref &&
                              f.kind !== 'property' &&
                              f.kind !== 'event' && <code title={key}>{active ? display(value) : key}</code>
                            )}
                          </div>
                        );
                      })}
                    </details>
                  );
                })}
            </details>
          );
        })}
        {!running && (
          <>
            <button
              className="script-add"
              aria-expanded={adding === scope}
              onClick={() => {
                setAdding(adding === scope ? '' : scope);
                setPreview(false);
              }}
            >
              ＋ 添加脚本
            </button>
            {adding === scope && (
              <div className="script-add-form">
                {!node && (
                  <label>
                    <input type="checkbox" checked={preview} onChange={(e) => setPreview(e.target.checked)} />{' '}
                    仅在预览环境运行
                  </label>
                )}
                <select aria-label="选择脚本" value={source} onChange={(e) => setSource(e.target.value)}>
                  <option value="">选择脚本文件</option>
                  {files
                    .filter((f) => !f.endsWith('.logic.ts'))
                    .map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                </select>
                <input placeholder="英文实例名" value={alias} onChange={(e) => setAlias(e.target.value)} />
                <div className="script-line">
                  <button onClick={create}>新建脚本</button>
                  <button onClick={attach}>挂载</button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    );
  };
  const transport = (
    <div className="script-transport" aria-label="运行控制">
      <button
        title={running ? (rt?.paused ? '继续' : '暂停') : '预览'}
        disabled={running && !rt}
        aria-pressed={running && !rt?.paused}
        onClick={() => {
          if (!running) play();
          else if (rt) {
            rt.paused = !rt.paused;
            onPause(rt.paused);
            tick((v) => v + 1);
          }
        }}
        data-symbol={running && !rt?.paused ? 'Ⅱ' : '▶'}
      >
        {running ? (rt?.paused ? '继续' : '暂停') : '预览'}
      </button>
      <button title="单步" disabled={!rt?.paused} onClick={() => rt?.step()} data-symbol="▸│">
        单步
      </button>
      <button title="重启" disabled={!running} onClick={restart} data-symbol="↻">
        重启
      </button>
      <button title="停止" disabled={!running} onClick={play} data-symbol="■">
        停止
      </button>
      <select
        aria-label="运行速度"
        disabled={!rt}
        value={rt?.time.scale ?? 1}
        onChange={(e) => {
          if (!rt) return;
          rt.time.scale = Number(e.target.value);
          tick((v) => v + 1);
        }}
      >
        {[0.1, 0.5, 1, 2, 5].map((v) => (
          <option value={v} key={v}>
            {v}×
          </option>
        ))}
      </select>
    </div>
  );
  const records = rt
    ? [...(live?.diagnostics ?? []).filter((d) => !rt.records.includes(d)), ...rt.records]
    : (live?.diagnostics ?? []);
  const errors = records.filter((d) => d.level !== '跟踪');
  const count = issues.length + errors.length;
  const tools = (
    <nav className="script-tools">
      {['源码', '控制台', '问题', '运行时', '模拟数据'].map((t) => (
        <button
          key={t}
          aria-expanded={t === tab}
          onClick={() => {
            setTab(t === tab ? '' : t);
            expand(false);
          }}
        >
          {t}
          {t === '问题' && !!count && <b>{count}</b>}
          {t === '源码' && dirty && ' ●'}
        </button>
      ))}
      {message && (
        <button className="script-message" title={message} onClick={() => msg('')}>
          {message} ×
        </button>
      )}
    </nav>
  );
  function closeFile(path: string) {
    const d = drafts[path];
    if (busy || (d.base !== d.code && !confirm('放弃 ' + path + ' 的修改？'))) return;
    const next = { ...drafts };
    delete next[path];
    setDrafts(next);
    if (file === path) {
      setFile(Object.keys(next).at(-1) ?? '');
      setSymbol('');
    }
  }
  function resize(y: number) {
    setHeight(Math.max(165, Math.min(window.innerHeight * 0.72, y)));
  }
  const dock = tab && (
    <section
      className={'script-bottom' + (wide ? ' maximized' : '')}
      style={{ height: wide ? '100%' : height }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {!wide && (
        <div
          role="separator"
          aria-label="调整底栏高度"
          aria-orientation="horizontal"
          tabIndex={0}
          className="script-grip"
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              resize(height + (e.key === 'ArrowUp' ? 20 : -20));
            }
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              resize(e.currentTarget.parentElement!.getBoundingClientRect().bottom - e.clientY);
          }}
          onDoubleClick={() => resize(310)}
        />
      )}
      <header>
        <strong>{tab}</strong>
        <div className="file-tabs">
          {tab === '源码' &&
            Object.entries(drafts).map(([path, item]) => (
              <div key={path} data-current={path === file}>
                <button title={path} onClick={() => void open(path)}>
                  <b>TS</b> {path.split('/').pop()}
                  {item.base !== item.code ? ' ●' : ''}
                </button>
                <button aria-label={'关闭 ' + path} disabled={busy} onClick={() => closeFile(path)}>
                  ×
                </button>
              </div>
            ))}
        </div>
        <button onClick={() => expand(!wide)}>{wide ? '还原' : '最大化'}</button>
        <button
          onClick={() => {
            setTab('');
            expand(false);
          }}
        >
          收起
        </button>
      </header>
      {message && <pre onClick={() => msg('')}>{message}</pre>}
      {tab === '源码' ? (
        <>
          <div className="script-line source-toolbar">
            <select value={file} onChange={(e) => void open(e.target.value)}>
              <option value="" disabled>
                打开文件
              </option>
              {[...new Set([...files, ...Object.keys(drafts)])].map((f) => (
                <option key={f} value={f}>
                  {drafts[f] && drafts[f].base !== drafts[f].code ? '● ' : ''}
                  {f}
                </option>
              ))}
            </select>
            <button onClick={create}>新建</button>
            <button
              disabled={!draft || busy || draft.base === null}
              onClick={() => {
                if (draft.base === draft.code || confirm('放弃当前文件的修改并重新读取磁盘？'))
                  void open(file, '', true);
              }}
            >
              重读磁盘
            </button>
            <button disabled={!draft || busy} onClick={() => void save()}>
              {busy ? '检查中…' : '保存源码'}
            </button>
          </div>
          {draft && (
            <div style={{ flex: 1, minHeight: 0 }}>
              <Suspense fallback="正在加载编辑器…">
                <Code
                  key={file + version}
                  file={file}
                  symbol={symbol}
                  code={draft.code}
                  save={() => void save()}
                  change={(code) => setDrafts((d) => ({ ...d, [file]: { ...d[file], code } }))}
                />
              </Suspense>
            </div>
          )}
          {!draft && <div className="script-empty">选择源文件，或从属性栏点击脚本名称打开。</div>}
        </>
      ) : (
        <div className="script-output">
          {tab === '模拟数据' ? (
            live ? (
              <PreviewData session={live} reset={restart} />
            ) : (
              <p>开始预览后可修改模拟数据。</p>
            )
          ) : tab === '运行时' ? (
            rt ? (
              <>
                <div className="script-line">
                  {rt.time.frameCount} 帧 · {rt.time.elapsed.toFixed(2)} 秒
                </div>
                {[...rt.scripts.values()].map((s) => (
                  <details open key={s.id}>
                    <summary>
                      {s.id} · {s.constructor.name}
                    </summary>
                    {s.members
                      .filter((f) => ['state', 'computed', 'input', 'property'].includes(f.kind))
                      .map((f) => (
                        <div key={f.name} className="script-line">
                          <button onClick={() => jump(s.id + '.' + f.name, false)}>{f.name}</button>
                          <code>{display(live?.view.values[s.id + '.' + f.name])}</code>
                        </div>
                      ))}
                  </details>
                ))}
              </>
            ) : (
              <p>运行后可查看所有脚本实例的实时数据。</p>
            )
          ) : (
            <>
              {tab === '问题' ? (
                <>
                  {!count && <p>没有发现问题</p>}
                  {issues.map((issue, i) => (
                    <button
                      className="script-record"
                      key={i}
                      onClick={() => {
                        const m = list.find((m) => issue.message.startsWith(m.id + ' ·'));
                        if (m) void open(m.source);
                        else onIssueSelect(issue);
                      }}
                    >
                      {issue.nodeId} {issue.message}
                    </button>
                  ))}
                </>
              ) : rt ? (
                <div className="script-line">
                  <label>
                    <input
                      type="checkbox"
                      checked={rt.tracing}
                      onChange={(e) => {
                        rt.tracing = e.target.checked;
                        tick((v) => v + 1);
                      }}
                    />{' '}
                    追踪
                  </label>
                  <button
                    onClick={() => {
                      rt.records.length = 0;
                      if (live) live.diagnostics.length = 0;
                      tick((v) => v + 1);
                    }}
                  >
                    清空记录
                  </button>
                </div>
              ) : (
                <p>运行后可查看脚本日志。</p>
              )}
              {(tab === '问题' ? errors : records).map((d, i) => (
                <button
                  key={i}
                  className="script-record"
                  data-level={d.level}
                  onDoubleClick={() => {
                    const mount = list.find((m) => m.id === d.id);
                    const location = d.message.match(/scripts\/([\w./-]+\.ts)(?:\?[^:\s]+)?:(\d+)/);
                    if (location) void open(location[1], '#' + location[2]);
                    else if (mount) void open(mount.source);
                  }}
                >
                  {d.time.toFixed(2)}　{d.id} · {d.message}
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </section>
  );
  return { transport, inspect, dock, tools };
}
