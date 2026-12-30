import * as monaco from 'monaco-editor/esm/vs/editor/editor.api';
import 'monaco-editor/esm/vs/editor/contrib/find/browser/findController';
import 'monaco-editor/esm/vs/editor/contrib/folding/browser/folding';
import 'monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution';
import 'monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution';
import 'monaco-editor/esm/vs/basic-languages/css/css.contribution';
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import { mountSourceLayout, type SourceLayoutState } from './sourceLayout';
import { moduleSources, sourceTabLabels } from './sourceIndex';
import './sources.css';

self.MonacoEnvironment ??= { getWorker: () => new EditorWorker() };
const endpoint = '/api/lab-module-sources';

async function listSources(): Promise<string[]> {
  const response = await fetch(endpoint, { cache: 'no-store' });
  if (!response.ok) throw Error('目录不可用');
  const names: string[] = await response.json();
  return names.map(name => '../../' + name);
}

async function readSource(path: string): Promise<string | null> {
  const response = await fetch(endpoint + '?file=' + encodeURIComponent(path.slice(6)), { cache: 'no-store' });
  if (response.status === 404) return null;
  if (!response.ok) throw Error('文件不可用');
  return response.json();
}

function language(path: string) {
  return path.endsWith('.css') ? 'css' : path.endsWith('js') ? 'javascript' : 'typescript';
}

type Entry = { moduleId: string; dependencies: readonly string[] };

type Source = { name: string; path: string };
type SourceTab = {
  source: Source;
  moduleId: string;
  root: HTMLDivElement;
  button: HTMLButtonElement;
  revision: number;
  state: 'loading' | 'synced' | 'stale' | 'deleted' | 'error';
  time?: string;
  model?: monaco.editor.ITextModel;
  view?: monaco.editor.ICodeEditorViewState | null;
};

type Workspace = {
  active?: string;
  selected: string;
  expanded: boolean;
  sidebar?: SourceLayoutState;
  collapsed: string[];
  tabs: { moduleId: string; path: string; view?: SourceTab['view']; snapshot?: string }[];
};

export function showSources(entries: readonly Entry[], initial: string, sourceKey: string) {
  let paths: string[] = [];
  const dialog = document.createElement('dialog');
  dialog.className = 'lab-sources';
  dialog.setAttribute('aria-label', '系统源码');
  dialog.innerHTML = `
    <header>
      <div class="source-picker"><button class="source-toggle"></button><select aria-label="选择系统"></select></div>
      <nav class="source-tabs" aria-label="已打开的源码"></nav>
      <div class="source-toolbar"></div>
      <div class="source-more" hidden><button>全部刷新</button><button>关闭其他标签</button></div>
    </header>
    <aside aria-label="源码目录">
      <div class="source-tools">
        <input type="search" aria-label="筛选文件和依赖" placeholder="筛选文件和依赖">
        <button type="button">全部折叠</button>
      </div>
      <div class="source-list"></div>
      <p hidden>没有匹配的文件或依赖</p>
    </aside>
    <div class="source-divider" role="separator" tabindex="0" aria-orientation="vertical"
      aria-label="调整源码目录宽度" title="拖动调整目录宽度，双击恢复默认"></div>
    <section class="source-code"></section>
    <footer><code></code><span>只读</span><span class="source-position"></span><span role="status"></span></footer>`;
  const layout = mountSourceLayout(dialog, scheduleSave);
  const { select, strip, close, refresh, copy, find, maximize } = layout;
  const tabs = new Map<string, SourceTab>();
  const rows = new Map<string, HTMLButtonElement>();
  let active: SourceTab | undefined;
  const aside = dialog.querySelector('aside')!;
  const title = dialog.querySelector('code')!;
  const status = dialog.querySelector<HTMLElement>('[role="status"]')!;
  const position = dialog.querySelector<HTMLElement>('.source-position')!;
  const fold = aside.querySelector('button')!;
  const [all, closeOthers] = Array.from(dialog.querySelectorAll<HTMLButtonElement>('.source-more button'));
  for (const entry of entries) select.add(new Option(entry.moduleId, entry.moduleId));
  document.body.append(dialog);
  dialog.showModal();
  const editor = monaco.editor.create(dialog.querySelector<HTMLElement>('.source-code')!, {
    model: null, automaticLayout: true, theme: 'vs-dark', readOnly: true, domReadOnly: true,
    wordWrap: 'on', wrappingIndent: 'same', lineNumbersMinChars: 3,
    minimap: { enabled: false }, scrollBeyondLastLine: false, fontSize: 14, padding: { top: 10 },
  });
  let request = 0;
  function clear() {
    if (active) {
      active.button.removeAttribute('aria-current');
      if (active.model) active.view = editor.saveViewState();
    }
    active = undefined;
    closeOthers.disabled = true;
    list.querySelector('[aria-current]')?.removeAttribute('aria-current');
    editor.setModel(null);
    position.textContent = '';
    request++;
    refresh.disabled = find.disabled = copy.disabled = true;
  }
  dialog.onclose = () => {
    clear();
    for (const tab of tabs.values()) tab.model?.dispose();
    tabs.clear();
    editor.dispose();
    dialog.remove();
  };
  function updatePosition() {
    const point = editor.getPosition();
    position.textContent = point ? '行 ' + point.lineNumber + '，列 ' + point.column : '';
  }
  editor.onDidChangeCursorPosition(updatePosition);
  closeOthers.onclick = () => {
    for (const tab of tabs.values()) if (tab !== active) closeTab(tab);
  };
  function forgetWorkspace() {
    try { sessionStorage.removeItem(sourceKey); } catch { /* Storage disabled. */ }
  }
  close.onclick = () => { forgetWorkspace(); dialog.close(); };
  dialog.oncancel = forgetWorkspace;
  find.onclick = () => { editor.focus(); editor.trigger('toolbar', 'actions.find', null); };
  copy.onclick = async () => {
    const ticket = request;
    try {
      await navigator.clipboard.writeText(editor.getValue());
      if (ticket === request) status.textContent = '已复制全文';
    } catch {
      if (ticket === request) status.textContent = '剪贴板不可用，请选中代码后手动复制';
    }
  };

  const filter = aside.querySelector('input')!;
  const list = aside.querySelector<HTMLElement>('.source-list')!;
  const empty = aside.querySelector('p')!;
  const collapsed = new Set<string>();
  const groups = new Map<string, HTMLDetailsElement>();

  function updateFoldButton() {
    const visible = [...groups.values()].filter(group => !group.hidden);
    fold.disabled = !visible.length;
    fold.textContent = visible.some(group => group.open) ? '全部折叠' : '全部展开';
  }

  function filterList() {
    const query = filter.value.trim().toLowerCase();
    for (const [label, group] of groups) {
      let count = 0;
      group.querySelectorAll('button').forEach(row => {
        row.hidden = !label.includes(query) && !row.title.toLowerCase().includes(query);
        if (!row.hidden) count++;
      });
      group.querySelector('small')!.textContent = String(count);
      group.hidden = !count;
      group.open = !!query || !collapsed.has(label);
    }
    updateFoldButton();
    empty.hidden = !fold.disabled;
    list.scrollTop = 0;
  }
  filter.oninput = filterList;
  fold.onclick = () => {
    const expand = ![...groups.values()].some(group => !group.hidden && group.open);
    for (const group of groups.values()) if (!group.hidden) group.open = expand;
    updateFoldButton();
  };

  function item(category: string, label: string, action: () => void) {
    let group = groups.get(category);
    if (!group) {
      const details = document.createElement('details');
      const summary = document.createElement('summary');
      summary.append(category, document.createElement('small'));
      details.append(summary);
      details.ontoggle = () => {
        if (!details.isConnected) return;
        if (!filter.value.trim()) {
          if (details.open) collapsed.delete(category);
          else collapsed.add(category);
        }
        updateFoldButton();
      };
      list.append(details);
      groups.set(category, details);
      group = details;
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = button.title = label;
    button.onclick = action;
    group.append(button);
    return button;
  }
  function updateLabels() {
    const opened = [...tabs.values()];
    const labels = sourceTabLabels(opened.map(tab => ({ moduleId: tab.moduleId, name: tab.source.name })));
    opened.forEach((tab, index) => {
      tab.button.querySelector('span')!.textContent = labels[index];
    });
    closeOthers.disabled = !active || tabs.size < 2;
  }
  function closeTab(tab: SourceTab) {
    const order = [...tabs.values()];
    const index = order.indexOf(tab);
    const current = active === tab;
    if (current) clear();
    tabs.delete(tab.source.path);
    tab.root.remove();
    updateLabels();
    tab.model?.dispose();
    if (!current) { saveWorkspace(); return; }
    const next = order[index + 1] ?? order[index - 1];
    if (next) {
      void activate(next);
      next.button.focus();
    } else {
      title.title = title.textContent = '选择源码文件';
      status.textContent = '';
      if (layout.state.hidden) layout.toggle.click();
      filter.focus();
      saveWorkspace();
    }
  }

  function showStatus() {
    const tab = active;
    refresh.disabled = !tab;
    find.disabled = copy.disabled = !tab?.model;
    status.dataset.state = tab?.state ?? '';
    if (!tab) { status.textContent = ''; return; }
    const model = tab.model;
    const info = model ? model.getLanguageId() + ' · ' + model.getLineCount() + ' 行　' : '';
    status.textContent = info + ({
      loading: '正在读取…',
      synced: '已同步 · ' + tab.time,
      stale: '外部已更新',
      deleted: model ? '文件已删除 · 显示上次读取的内容' : '文件已删除',
      error: model ? '读取失败 · 显示上次读取的内容' : '读取失败，请重新读取',
    })[tab.state];
  }

  function mark(tab: SourceTab, state: SourceTab['state']) {
    tab.state = state;
    tab.root.dataset.state = state;
    tab.button.setAttribute('aria-description', ({ stale: '外部已更新', deleted: '文件已删除', loading: '正在读取', synced: '已同步', error: '读取失败' })[state]);
    if (active === tab) showStatus();
    if (state === 'deleted') saveWorkspace();
    else if (state === 'synced') scheduleSave();
  }

  function attach(tab: SourceTab) {
    if (!tab.model || active !== tab || editor.getModel() === tab.model) return;
    editor.setModel(tab.model);
    if (tab.view) editor.restoreViewState(tab.view);
    updatePosition();
  }

  async function sync(tab: SourceTab) {
    const { path } = tab.source;
    const revision = ++tab.revision;
    mark(tab, 'loading');
    try {
      const text = await readSource(path);
      if (revision !== tab.revision || tabs.get(path) !== tab) return;
      if (text === null) {
        mark(tab, 'deleted');
        return;
      }
      if (!tab.model) {
        tab.model = monaco.editor.createModel(text, language(path));
      } else if (tab.model.getValue() !== text) {
        if (active === tab) tab.view = editor.saveViewState();
        tab.model.setValue(text);
        if (active === tab && tab.view) editor.restoreViewState(tab.view);
      }
      attach(tab);
      tab.time = new Date().toLocaleTimeString();
      mark(tab, 'synced');
    } catch {
      if (revision === tab.revision && tabs.get(path) === tab) mark(tab, 'error');
    }
  }

  function activate(tab: SourceTab) {
    const { path } = tab.source;
    if (select.value !== tab.moduleId) renderList(tab.moduleId);
    if (active !== tab) {
      clear();
      active = tab;
    }
    updateLabels();
    tab.button.setAttribute('aria-current', 'page');
    tab.root.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    rows.get(path)?.setAttribute('aria-current', 'true');
    title.title = title.textContent = tab.button.title;
    attach(tab);
    showStatus();
    saveWorkspace();
    if (tab.state === 'stale' || tab.state === 'error') void sync(tab);
  }

  function openFile(source: Source, moduleId: string) {
    const existing = tabs.get(source.path);
    if (existing) {
      existing.moduleId = moduleId;
      void activate(existing);
      return;
    }
    activate(addTab(source, moduleId));
  }

  function addTab(source: Source, moduleId: string) {
    const root = document.createElement('div');
    const button = document.createElement('button');
    const badge = document.createElement('b');
    badge.textContent = source.name.split('.').pop()!.toUpperCase();
    badge.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.textContent = source.name;
    button.append(badge, label);
    button.setAttribute('aria-label', source.name);
    button.title = 'labs/' + source.path.slice(6);
    const remove = document.createElement('button');
    remove.textContent = '×';
    remove.title = '关闭 ' + source.name;
    remove.setAttribute('aria-label', remove.title);
    root.append(button, remove);
    const tab: SourceTab = { source, moduleId, root, button, revision: 0, state: 'stale' };
    button.onclick = () => void activate(tab);
    remove.onclick = () => closeTab(tab);
    root.onauxclick = event => { if (event.button === 1) closeTab(tab); };
    strip.append(root);
    tabs.set(source.path, tab);
    return tab;
  }

  function sourcesFor(id: string) {
    const sources = moduleSources(paths, id);
    if (sources.length) {
      const styles = ['../../kit/styles.css'];
      if (id === 'other-party-data') styles.unshift('../../modules/combat/turn-manager/teamFields.css');
      for (const path of styles) if (paths.includes(path)) {
        sources.push({ path, name: path.split('/').pop()!, category: '共享面板样式', rank: 99 });
      }
    }
    return sources;
  }

  function renderList(id: string) {
    rows.clear();
    select.value = id;
    list.replaceChildren();
    groups.clear();
    filter.value = '';
    const sources = sourcesFor(id);
    for (const source of sources) {
      rows.set(source.path, item(source.category, source.name, () => openFile(source, id)));
    }
    const deps = entries.find(entry => entry.moduleId === id)?.dependencies ?? [];
    for (const dep of deps) item('依赖系统', '→ ' + dep, () => navigate(dep));
    filterList();
    return sources[0];
  }
  function navigate(id: string) {
    const first = renderList(id);
    if (first) openFile(first, id);
    else {
      clear();
      title.title = title.textContent = id;
      status.textContent = '此系统没有登记源码';
    }
  }
  let listing = 0;
  async function updateList() {
    const revision = ++listing;
    try {
      const next = await listSources();
      if (listing !== revision || !dialog.open) return;
      paths = next;
      const query = filter.value;
      const top = list.scrollTop;
      renderList(select.value);
      filter.value = query;
      filterList();
      list.scrollTop = top;
      if (active) rows.get(active.source.path)?.setAttribute('aria-current', 'true');
      return true;
    } catch {
      if (listing === revision) status.textContent = '目录读取失败，请点击全部刷新';
    }
  }

  function refreshAll() {
    void updateList().then(ok => { if (ok && !active && !tabs.size) navigate(select.value); });
    for (const tab of tabs.values()) void sync(tab);
  }
  refresh.onclick = () => { if (active) void sync(active); };
  all.onclick = refreshAll;
  let directoryTimer: number | undefined;
  function changed({ event, name }: { event: string; name: string }) {
    const path = '../../' + name;
    if (event !== 'change' || !paths.includes(path)) {
      clearTimeout(directoryTimer);
      directoryTimer = window.setTimeout(updateList, 100);
    }
    const tab = tabs.get(path);
    if (!tab) return;
    tab.revision++;
    if (event === 'unlink') mark(tab, 'deleted');
    else if (active === tab) void sync(tab);
    else mark(tab, 'stale');
  }

  let initialized = false;
  function saveWorkspace() {
    if (!dialog.open || !initialized) return;
    const saved = {
      selected: select.value,
      active: active?.source.path,
      expanded: dialog.classList.contains('expanded'),
      sidebar: layout.state,
      collapsed: [...collapsed],
      tabs: [...tabs.values()].map(tab => ({
        path: tab.source.path, moduleId: tab.moduleId,
        view: tab === active && editor.getModel() ? editor.saveViewState() : tab.view,
        snapshot: tab.state === 'deleted' ? tab.model?.getValue() : undefined,
      })),
    };
    try { sessionStorage.setItem(sourceKey, JSON.stringify(saved)); } catch { /* Storage may be unavailable. */ }
  }
  async function start() {
    let saved: Workspace | undefined;
    try {
      const raw = sessionStorage.getItem(sourceKey);
      if (!initial && raw) saved = JSON.parse(raw);
    } catch { /* Fall back to the initial module. */ }
    const fallback = initial || entries[0]?.moduleId;
    const valid = (id: string) => entries.some(entry => entry.moduleId === id);
    layout.restore(saved?.sidebar);
    if (saved?.expanded) maximize.click();
    if (Array.isArray(saved?.collapsed)) saved.collapsed.forEach(label => collapsed.add(label));
    select.value = saved && valid(saved.selected) ? saved.selected : fallback;
    const selected = select.value;
    refresh.disabled = find.disabled = copy.disabled = true;
    status.textContent = '正在读取目录…';
    if (!await updateList()) { initialized = true; return; }
    initialized = true;
    if (active) return saveWorkspace();
    if (select.value !== selected) return navigate(select.value);
    if (!saved || !Array.isArray(saved.tabs)) return navigate(selected);
    for (const record of saved.tabs) {
      if (!valid(record.moduleId) || typeof record.path !== 'string' || tabs.has(record.path)) continue;
      const source = sourcesFor(record.moduleId).find(file => file.path === record.path);
      const name = record.path.split('/').pop();
      if (!name || (!source && record.path !== '../../kit/styles.css' && !record.path.startsWith('../../modules/'))) continue;
      const tab = addTab(source ?? { name, path: record.path }, record.moduleId);
      tab.view = record.view;
      if (record.snapshot != null) tab.model = monaco.editor.createModel(record.snapshot, language(record.path));
      if (!source) mark(tab, 'deleted');
    }
    const current = tabs.get(saved.active ?? '') ?? tabs.values().next().value;
    if (current) activate(current);
    else if (saved.tabs.length) navigate(selected);
    else { title.title = title.textContent = '选择源码文件'; showStatus(); }
  }

  select.onchange = () => navigate(select.value);
  const hot = import.meta.hot;
  hot?.on('lab:source', changed);
  hot?.on('vite:ws:connect', refreshAll);
  let saveTimer: number | undefined;
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(saveWorkspace, 180);
  }
  editor.onDidScrollChange(scheduleSave);
  editor.onDidChangeCursorSelection(scheduleSave);
  list.addEventListener('toggle', scheduleSave, true);
  window.addEventListener('pagehide', saveWorkspace, true);
  dialog.addEventListener('close', () => {
    window.removeEventListener('pagehide', saveWorkspace, true);
    clearTimeout(directoryTimer);
    clearTimeout(saveTimer);
    hot?.off('lab:source', changed);
    hot?.off('vite:ws:connect', refreshAll);
  });
  void start().catch(() => { forgetWorkspace(); initialized = true; navigate(initial || entries[0].moduleId); });
  return dialog;
}
