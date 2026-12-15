import { resolvePresetCatalog, searchCatalog, type CatalogNode, type PresetCatalog } from './resolvePresetCatalog.ts';
import { openCommandMenu, type CommandMenuEntry } from '../ui/menu/commandMenu.ts';

function readKeys(storageKey: string): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    if (Array.isArray(list)) return list.filter(key => typeof key === 'string');
  } catch { /* Storage may be unavailable or contain old preferences. */ }
  return [];
}

export function createPresetCatalogMenu(
  catalog: PresetCatalog, namespace: string, trigger: HTMLButtonElement,
  star: HTMLButtonElement, choose: (key: string) => void, leftOf?: HTMLElement,
) {
  const favorites = new Set(readKeys(namespace + '.favorites'));
  let recent = readKeys(namespace + '.recent');
  let names = new Map<string, string>();
  let tree = resolvePresetCatalog(catalog, []);
  let selected = '';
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
  star.addEventListener('click', () => {
    if (!favorites.delete(selected)) favorites.add(selected);
    save('.favorites', [...favorites]);
    select(selected);
  });
  function leaf(key: string, detail = false): CommandMenuEntry {
    return {
      id: 'preset:' + key, checked: key === selected,
      label: shortName(key) + (detail ? '\n' + tree.paths.get(key)?.[0] + ' · ' + key : ''),
      action: () => choose(key),
    };
  }
  function hasEntries(node: CatalogNode): boolean {
    return node.keys.length > 0 || node.children.some(hasEntries);
  }
  function folder(node: CatalogNode): CommandMenuEntry {
    const empty = !hasEntries(node);
    return {
      id: 'folder:' + node.id, label: node.name, disabled: empty,
      children: empty ? undefined : () => [
        ...node.children.map(folder), ...node.keys.map(key => leaf(key)),
      ],
    };
  }
  trigger.addEventListener('click', () => {
    const personal = (id: string, name: string, keys: string[]) =>
      folder({ id, name, keys: keys.filter(key => names.has(key)), children: [] });
    openCommandMenu({
      anchor: { type: 'element', element: trigger, leftOf }, ariaLabel: '场景预设',
      onClose: () => trigger.setAttribute('aria-expanded', 'false'),
      items: [
        personal('favorites', '★ 收藏场景', [...favorites]),
        personal('recent', '最近使用', recent),
        { type: 'separator' }, ...tree.roots.map(folder),
      ],
      search: {
        placeholder: '搜索场景名称、Key 或分类路径',
        results(query) {
          const matches = searchCatalog(tree.paths, names, query);
          return matches.length ? matches.map(key => leaf(key, true))
            : [{ id: 'empty', label: '没有匹配的场景', disabled: true }];
        },
      },
    });
    trigger.setAttribute('aria-expanded', 'true');
  });
  return {
    select,
    update(entries: Map<string, string>, key: string) {
      names = entries;
      tree = resolvePresetCatalog(catalog, [...names.keys()]);
      select(key);
    },
    loaded(key: string) {
      if (recent[0] === key || !names.has(key)) return;
      recent = [key, ...recent.filter(item => item !== key && names.has(item))].slice(0, 10);
      save('.recent', recent);
    },
  };
}
