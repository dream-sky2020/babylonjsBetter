import { resolvePresetCatalog, searchCatalog, type CatalogNode, type PresetCatalog } from './resolvePresetCatalog.ts';

function readKeys(storageKey: string): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    if (Array.isArray(list)) return list.filter(key => typeof key === 'string');
  } catch { /* Storage may be unavailable or contain old preferences. */ }
  return [];
}

export function createPresetCatalogMenu(
  catalog: PresetCatalog, namespace: string, trigger: HTMLButtonElement,
  star: HTMLButtonElement, choose: (key: string) => void, create?: (key: string, name: string) => void,
) {
  const favorites = new Set(readKeys(namespace + '.favorites'));
  let recent = readKeys(namespace + '.recent');
  let names = new Map<string, string>();
  let tree = resolvePresetCatalog(catalog, []);
  let selected = '';
  let scope = readKeys(namespace + '.scope')[0] ?? '';
  const folders = new Map<string, { path: string; keys: string[] }>();
  function indexFolder(node: CatalogNode, parent: string, labels: string[]): string[] {
    const id = parent + '/' + node.id;
    const path = [...labels, node.name];
    const keys = [...new Set([...node.keys, ...node.children.flatMap(child => indexFolder(child, id, path))])];
    folders.set(id, { path: path.join(' / '), keys });
    return keys;
  }
  function save(suffix: string, keys: string[]) {
    try { localStorage.setItem(namespace + suffix, JSON.stringify(keys)); }
    catch { /* Keep session preferences when storage is disabled. */ }
  }
  const shortName = (key: string) => (names.get(key) || key)
    .replace(/ · \d+模型 · 模型 .*$/, '').replace(/ 资源 · 模型加载测试$/, '');
  function select(key: string) {
    selected = key;
    const path = tree.paths.get(key)?.[0];
    trigger.textContent = key ? shortName(key) : '暂无预设';
    trigger.title = key ? [path, names.get(key), key].join('\n') : '';
    const saved = favorites.has(key);
    star.textContent = saved ? '★' : '☆';
    star.title = saved ? '取消收藏所选预设' : '收藏所选预设';
    star.setAttribute('aria-label', star.title);
    star.setAttribute('aria-pressed', String(saved));
    trigger.disabled = star.disabled = !key;
  }
  function toggleFavorite(key: string) {
    if (!favorites.delete(key)) favorites.add(key);
    save('.favorites', [...favorites]);
    select(selected);
  }
  star.onclick = () => toggleFavorite(selected);

  const dialog = document.createElement('dialog');
  dialog.className = 'preset-window';
  document.body.append(dialog);
  trigger.setAttribute('aria-haspopup', 'dialog');
  const make = <T extends keyof HTMLElementTagNameMap>(tag: T, cls = '', text = '') => {
    const el = document.createElement(tag);
    el.className = cls;
    el.textContent = text;
    return el;
  };
  const button = (text: string, click: () => void, cls = '') => {
    const el = make('button', cls, text);
    el.type = 'button';
    el.onclick = click;
    return el;
  };
  function close() {
    dialog.close();
    trigger.setAttribute('aria-expanded', 'false');
    trigger.focus();
  }
  dialog.oncancel = e => { e.preventDefault(); close(); };
  dialog.onpointerdown = e => {
    const r = dialog.getBoundingClientRect();
    if (e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) close();
  };
  function show(mode: string, title: string) {
    dialog.onkeydown = null;
    dialog.replaceChildren();
    dialog.dataset.mode = mode;
    dialog.setAttribute('aria-label', title);
    if (!dialog.open) dialog.showModal();
    trigger.setAttribute('aria-expanded', 'true');
    if (mode === 'quick') {
      const r = trigger.getBoundingClientRect();
      dialog.style.left = Math.max(6, Math.min(r.left, window.innerWidth - dialog.offsetWidth - 6)) + 'px';
      dialog.style.top = r.bottom + 4 + 'px';
    } else {
      dialog.style.left = dialog.style.top = '';
      const head = make('header', '', title);
      const exit = button('×', close);
      exit.setAttribute('aria-label','关闭');
      head.append(exit);
      dialog.append(head);
    }
  }
  function newScene() {
    if (!create) return;
    show('new', '新建场景预设');
    const form = make('form');
    const name = make('input'), key = make('input'), error = make('p','preset-error');
    for (const [label, input] of [['场景名称', name], ['场景 Key', key]] as const) {
      const field = make('label', '', label);
      input.required = true;
      input.autocomplete = 'off';
      field.append(input);
      form.append(field);
    }
    key.placeholder = '英文字母、数字、短横线或下划线';
    const ok = make('button','primary','创建草稿');
    const foot = make('footer');
    foot.append(button('取消', close), ok);
    form.append(make('p','','创建带环境光的空场景。保存后才写入预设目录。'),error,foot);
    form.onsubmit = e => {
      e.preventDefault();
      try {
        if (!name.value.trim() || !key.value.trim()) throw new Error('请填写场景名称和 Key');
        create(key.value.trim(), name.value.trim());
        close();
      } catch (err) { error.textContent = (err as Error).message; }
    };
    dialog.append(form);
    name.focus();
  }
  let location = readKeys(namespace + '.location')[0] ?? 'all';
  function open(full: boolean, query = '') {
    if (trigger.disabled) return;
    show(full ? 'browser' : 'quick', full ? '打开场景预设' : '切换场景预设');
    const input = make('input','preset-search');
    const scoped = full ? undefined : folders.get(scope);
    const allowed = scoped && new Set(scoped.keys);
    const inScope = (key: string) => !allowed || allowed.has(key);
    input.placeholder = scoped ? '在当前文件夹中搜索名称或 Key' : '搜索全部场景、Key 或分类路径';
    input.setAttribute('aria-label',input.placeholder);
    input.value = query;
    const body = make('div','preset-body'), nav = make('nav'), list = make('div','preset-list');
    const foot = make('footer'), detail = make('span','preset-key');
    const groups = new Map<string, { label: string; keys: string[]; el: HTMLButtonElement }>();
    let active = selected;
    const accept = () => {
      if (!active) return;
      close();
      if (active !== selected) choose(active);
    };
    const ok = button('打开场景', accept, 'primary');
    function setScope(id: string) {
      scope = id;
      save('.scope', [id]);
      const first = folders.get(id)?.keys[0];
      if (!first) { open(false); return; }
      close();
      if (first !== selected) choose(first);
    }
    const useFolder = button('打开文件夹', () => setScope(location), 'preset-use-folder');
    let folderOnly = false;
    function group(id: string, label: string, keys: string[], depth = 0) {
      const el = button(label, () => {
        location = id;
        folderOnly = folders.has(id);
        save('.location', [id]);
        input.value = '';
        render();
      });
      el.dataset.group = id;
      el.style.paddingLeft = 12 + depth * 14 + 'px';
      el.append(make('small','',String(keys.length)));
      groups.set(id, { label, keys, el });
      return el;
    }
    function folder(node: CatalogNode, depth: number, path: string): HTMLDivElement {
      const id = path + '/' + node.id;
      const children = node.children.map(child => folder(child, depth + 1, id));
      const { keys } = folders.get(id)!;
      const el = make('div','preset-folder');
      const row = make('div','preset-branch');
      const entry = group(id,node.name,keys,depth);
      if (children.length) {
        const branch = make('div');
        branch.hidden = !location.startsWith(id + '/');
        const caret = button('', () => {
          branch.hidden = !branch.hidden;
          caret.setAttribute('aria-expanded', String(!branch.hidden));
        }, 'caret');
        caret.setAttribute('aria-label','展开或折叠' + node.name);
        caret.setAttribute('aria-expanded',String(!branch.hidden));
        caret.style.left = 4 + (depth - 1) * 14 + 'px';
        branch.append(...children);
        row.append(caret);
        el.append(row,branch);
      } else el.append(row);
      row.append(entry);
      return el;
    }
    const known = (keys: Iterable<string>) => [...keys].filter(k => names.has(k));
    if (full) {
      nav.append(group('recent','最近打开',known(recent).slice(0,10)),group('favorites','我的收藏',known(favorites)),
        group('all','全部场景',[...names.keys()]),make('hr'), ...tree.roots.map(node => folder(node,1,'folder')));
      if (!groups.has(location)) location = 'all';
      body.append(nav);
      foot.append(detail, useFolder, button('取消',close), ok);
    } else {
      if (scoped) {
        const bar = make('div','preset-scope');
        const title = button(scoped.path, () => { location = scope; open(true); });
        title.title = scoped.path + ' · 切换文件夹';
        bar.append(title, button('全部场景', () => setScope('')));
        dialog.append(bar);
      }
      foot.append(button('打开场景预设…', () => open(true,input.value)));
      foot.firstElementChild!.append(make('kbd','','Ctrl + O'));
      if (create) foot.append(button('＋ 新建场景预设',newScene));
    }
    body.append(list);
    dialog.append(input, body, foot);
    let rows: HTMLButtonElement[] = [];
    // A scene may appear in both shortcuts and the ordered folder list.
    let activeRow: HTMLButtonElement | undefined;
    function highlight(row?: HTMLButtonElement, scroll = false) {
      for (const r of rows) r.classList.toggle('active', r === row);
      activeRow = row;
      active = row?.dataset.key ?? '';
      detail.textContent = active ? 'Key   ' + active : folders.get(location)?.path ?? '';
      detail.title = detail.textContent;
      ok.disabled = !active;
      if (scroll) row?.scrollIntoView?.({block:'nearest'});
    }
    function section(label: string, keys: string[], container = list, items = container) {
      if (!keys.length) return;
      container.append(make('h3','',label + '   ·   ' + keys.length));
      for (const key of keys) {
        const row = button('', () => { folderOnly = false; highlight(row); if (!full) accept(); }, 'preset-row');
        row.dataset.key = key;
        row.onfocus = () => { folderOnly = false; highlight(row); };
        row.title = [names.get(key), key, ...(tree.paths.get(key) ?? [])].join('\n');
        const icon = make('i');
        icon.setAttribute('aria-hidden','true');
        icon.style.background = 'hsl(' + ([...key].reduce((a,c) => a*31+c.charCodeAt(0) | 0, 0) % 360) + ' 48% 62%)';
        const text = make('span');
        const paths = tree.paths.get(key) ?? [];
        const path = scoped ? paths.find(p => p === scoped.path || p.startsWith(scoped.path + ' / ')) : paths[0];
        text.append(make('b','',shortName(key)),make('small','',scoped && path === scoped.path ? key : path + (full ? '  ·  ' + key : '')));
        row.append(icon,text);
        if (key === selected) row.append(make('em','','当前'));
        row.ondblclick = accept;
        const wrap = make('div','preset-item');
        wrap.append(row);
        if (full) {
          const fav = button(favorites.has(key) ? '★' : '☆', () => {
            toggleFavorite(key);
            const group = groups.get('favorites')!;
            group.keys = known(favorites);
            group.el.lastElementChild!.textContent = String(group.keys.length);
            const y = list.scrollTop;
            render();
            list.scrollTop = y;
          },'preset-fav');
          fav.setAttribute('aria-label',(favorites.has(key) ? '取消收藏 ' : '收藏 ') + shortName(key));
          wrap.append(fav);
        }
        rows.push(row);
        items.append(wrap);
      }
    }
    function render() {
      list.replaceChildren();
      rows = [];
      const q = input.value.trim();
      const folderList = scoped && !q ? make('div','preset-folder-list') : undefined;
      list.classList.toggle('is-scoped', !!folderList);
      for (const [id,g] of groups) g.el.classList.toggle('active', !q && id === location);
      useFolder.hidden = !!q || !folders.has(location);
      useFolder.title = folders.get(location)?.path ?? '';
      if (q) section('搜索结果',searchCatalog(tree.paths,names,q).filter(inScope));
      else if (full) {
        const group = groups.get(location)!;
        section(group.label,group.keys);
      } else {
        const latest = known(recent).filter(inScope).slice(0,3);
        if (scoped && folderList) {
          const pinned = make('div','preset-shortcuts');
          section('最近打开',latest,pinned);
          section('最近收藏',known(favorites).filter(inScope).reverse().slice(0,3),pinned);
          if (pinned.childElementCount) list.append(pinned);
          section('文件夹场景',scoped.keys,list,folderList);
          if (scoped.keys.length) list.append(folderList);
        } else {
          section('最近打开',latest);
          section('我的收藏',known(favorites).filter(key => !latest.includes(key)));
        }
      }
      if (!rows.length) list.append(make('p','preset-empty',q ? '没有匹配的场景' : '这里还没有场景'));
      const current = folderList && rows.find(r => r.dataset.key === selected && folderList.contains(r));
      highlight(folderOnly && !q ? undefined : current || (!q && rows.find(r => r.dataset.key === active)) || rows[0]);
      list.scrollTop = 0;
      if (current && folderList) {
        const row = current.getBoundingClientRect();
        const pane = folderList.getBoundingClientRect();
        folderList.scrollTop = row.top - pane.top + (row.height - pane.height) / 2;
      }
      if (full && !q) rows.find(r => r.dataset.key === active)?.scrollIntoView?.({block:'nearest'});
    }
    input.oninput = () => { folderOnly = false; active = selected; render(); };
    dialog.onkeydown = e => {
      if (e.isComposing || e.key === 'Escape') return;
      if (e.target !== input && !(e.target as HTMLElement).closest('.preset-row')) return;
      if (e.key === 'Enter') { e.preventDefault(); if (full && folderOnly && !active) useFolder.click(); else accept(); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        folderOnly = false;
        const index = activeRow ? rows.indexOf(activeRow) : -1;
        highlight(rows[Math.max(0, Math.min(rows.length - 1,index + (e.key === 'ArrowDown' ? 1 : -1)))],true);
        input.focus();
      }
    };
    render();
    input.focus();
    input.select();
  }
  const shortcut = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
      e.preventDefault();
      if (dialog.dataset.mode !== 'new' || !dialog.open) open(true);
    }
  };
  window.addEventListener('keydown',shortcut,true);
  dialog.addEventListener('keydown',e => e.stopPropagation());
  trigger.onclick = () => open(false);
  return {
    dispose() {
      window.removeEventListener('keydown',shortcut,true);
      trigger.onclick = star.onclick = null;
      dialog.remove();
    },
    select,
    update(entries: Map<string, string>, key: string) {
      names = entries;
      tree = resolvePresetCatalog(catalog, [...names.keys()]);
      folders.clear();
      for (const root of tree.roots) indexFolder(root, 'folder', []);
      if (!folders.has(scope)) scope = '';
      select(key);
    },
    loaded(key: string) {
      if (recent[0] === key || !names.has(key)) return;
      // Keep one entry per known key so other folders cannot evict this folder's history.
      recent = [key, ...recent.filter(item => item !== key && names.has(item))];
      save('.recent', recent);
    },
  };
}
