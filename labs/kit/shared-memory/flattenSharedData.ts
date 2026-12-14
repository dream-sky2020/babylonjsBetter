export type SharedDataField = { path: string; value: string };
export type SharedDataLeaf = SharedDataField & { scalar?: string | number | boolean | null };

/** Bounded flat debug fields, preserving object paths without a nested tree UI. */
export const flattenSharedData = (value: unknown, limit = 200): SharedDataField[] => {
  const fields: SharedDataField[] = [];
  const seen = new WeakSet<object>();
  let truncated = false;
  const visit = (item: unknown, path: string, depth: number) => {
    if (fields.length >= limit) { truncated = true; return; }
    const add = (text: string) => fields.push({ path: path || '值', value: text });
    if (item === null || typeof item !== 'object') {
      add(typeof item === 'string' ? item : String(item));
      return;
    }
    if (seen.has(item)) { add('[重复引用]'); return; }
    if (depth >= 8) { add('[深度已截断]'); return; }
    seen.add(item);
    if (item instanceof Date) { add(item.toISOString()); return; }
    if (item instanceof Map) { add(`Map (${item.size})`); return; }
    if (item instanceof Set) { add(`Set (${item.size})`); return; }
    if (Array.isArray(item)) {
      add(`数组 (${item.length})`);
      for (let index = 0; index < Math.min(item.length, 20); index += 1) visit(item[index], `${path}[${index}]`, depth + 1);
      if (item.length > 20 && fields.length < limit) fields.push({ path: `${path}[…]`, value: `其余 ${item.length - 20} 项未显示` });
      return;
    }
    const entries = Object.entries(item);
    if (!entries.length) { add('{}'); return; }
    for (const [key, child] of entries) {
      visit(child, path ? `${path}.${key}` : key, depth + 1);
      if (fields.length >= limit) { truncated = true; break; }
    }
  };
  visit(value, '', 0);
  if (truncated) fields.push({ path: '…', value: `最多显示 ${limit} 个字段；请缩小 inspect 摘要。` });
  return fields;
};

const propertyPath = (path: string, key: string) => /^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(key)
  ? (path ? `${path}.${key}` : key)
  : `${path}[${JSON.stringify(key)}]`;

const mapKey = (key: unknown, index: number): string => {
  if (typeof key === 'string') return JSON.stringify(key);
  if (key === null || ['number', 'boolean', 'bigint', 'undefined'].includes(typeof key)) {
    return typeof key === 'bigint' ? `${key}n` : String(key);
  }
  return `键 #${index + 1}`;
};

/** Enumerates leaf rows from a debug projection, including entries in Maps and Sets. */
export function collectSharedDataRows(value: unknown, limit = 2000): SharedDataLeaf[] {
  const rows: SharedDataLeaf[] = [];
  const ancestors = new Set<object>();
  let truncated = false;
  const add = (path: string, text: string, scalar?: SharedDataLeaf['scalar']) =>
    rows.push({ path: path || '值', value: text, ...(scalar !== undefined && { scalar }) });
  const atLimit = () => {
    if (rows.length < limit) return false;
    truncated = true;
    return true;
  };

  const visit = (item: unknown, path: string, depth: number): void => {
    if (item === null || typeof item !== 'object') {
      const scalar = item === null || typeof item === 'string' || typeof item === 'boolean' ||
        (typeof item === 'number' && Number.isFinite(item)) ? item : undefined;
      add(path, item === '' ? '""' : String(item), scalar);
      return;
    }
    if (item instanceof Date) {
      add(path, Number.isNaN(item.getTime()) ? '[无效日期]' : item.toISOString());
      return;
    }
    if (ancestors.has(item)) { add(path, '[循环引用]'); return; }
    if (depth >= 32) { add(path, '[深度已截断]'); return; }
    ancestors.add(item);
    if (item instanceof Map) {
      let index = 0;
      for (const [key, child] of item) {
        if (atLimit()) break;
        visit(child, `${path}[${mapKey(key, index)}]`, depth + 1);
        index += 1;
      }
      if (!item.size) add(path, 'Map (0 项)');
    } else if (item instanceof Set) {
      let index = 0;
      for (const child of item) {
        if (atLimit()) break;
        visit(child, `${path}[${index}]`, depth + 1);
        index += 1;
      }
      if (!item.size) add(path, 'Set (0 项)');
    } else {
      const keys = Object.keys(item);
      if (!keys.length) add(path, Array.isArray(item) ? `数组 (${item.length} 项)` : '{}');
      for (const key of keys) {
        if (atLimit()) break;
        const childPath = Array.isArray(item) && /^(0|[1-9]\d*)$/.test(key) && Number(key) < item.length
          ? `${path}[${key}]` : propertyPath(path, key);
        let child: unknown;
        try { child = (item as Record<string, unknown>)[key]; }
        catch (error) {
          add(childPath, `[读取失败：${error instanceof Error ? error.message : String(error)}]`);
          continue;
        }
        visit(child, childPath, depth + 1);
      }
    }
    ancestors.delete(item);
  };

  visit(value, '', 0);
  if (truncated) add('…', `此共享数据最多展开 ${limit} 行，可返回原数据表分组查看。`);
  return rows;
}
