export interface PresetFolder {
  id: string;
  name: string;
  presets?: string[];
  match?: { prefix?: string; suffix?: string };
  children?: PresetFolder[];
}
export interface PresetCatalog { version: number; folders: PresetFolder[] }
export interface CatalogNode {
  id: string;
  name: string;
  keys: string[];
  children: CatalogNode[];
}

// Explicit references may appear in multiple folders. Rules claim remaining keys
// in declaration order, with child rules taking precedence over their parent.
export function resolvePresetCatalog(catalog: PresetCatalog, keys: string[]) {
  const available = new Set(keys);
  const remaining = new Set(keys);
  const paths = new Map<string, string[]>();
  const folders = catalog.version === 1 ? catalog.folders : [];
  function reserve(folder: PresetFolder) {
    folder.presets?.forEach(key => remaining.delete(key));
    folder.children?.forEach(reserve);
  }
  folders.forEach(reserve);
  function visit(folder: PresetFolder, parent: string[]): CatalogNode {
    const path = [...parent, folder.name];
    const children = folder.children?.map(child => visit(child, path)) ?? [];
    const entries = [...new Set(folder.presets)].filter(key => available.has(key));
    const rule = folder.match;
    if (rule?.prefix || rule?.suffix) {
      const matches = [...remaining].filter(key =>
        key.startsWith(rule.prefix ?? '') && key.endsWith(rule.suffix ?? ''));
      matches.sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true }));
      for (const key of matches) {
        remaining.delete(key);
        entries.push(key);
      }
    }
    for (const key of entries) {
      const labels = paths.get(key) ?? [];
      labels.push(path.join(' / '));
      paths.set(key, labels);
    }
    return { id: folder.id, name: folder.name, keys: entries, children };
  }
  const roots = folders.map(folder => visit(folder, []));
  if (remaining.size) roots.push(visit({ id: 'uncategorized', name: '未分类', presets: [...remaining] }, []));
  return { roots, paths };
}

export function searchCatalog(paths: Map<string, string[]>, names: Map<string, string>, query: string) {
  const words = query.trim().toLowerCase().split(/\s+/);
  return [...paths].filter(([key, categories]) => {
    const text = [key, names.get(key), ...categories].join(' ').toLowerCase();
    return words.every(word => text.includes(word));
  }).map(([key]) => key);
}
