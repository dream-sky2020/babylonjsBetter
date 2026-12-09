import type { DialogueDataFieldDisplay, DialogueDataRenderMode } from './dialogueMap.types.ts';

// Match whole quoted strings before considering unquoted object keys.
const unquotedKeys = /"(?:\\[\s\S]|[^"\\])*"|([,{]\s*)([\p{ID_Start}$_][\p{ID_Continue}$]*)(?=\s*:)/gu;
const pointerPattern = /^(?:\/(?:[^~/]|~[01])*)*$/;
const formatValue = (value: unknown): string => typeof value === 'string' ? value : JSON.stringify(value);
const isPointer = (value: unknown): value is string => typeof value === 'string' && (value === '' || value.startsWith('/')) && pointerPattern.test(value);

export function isDialogueDataFieldDisplay(value: unknown): value is DialogueDataFieldDisplay {
  if (typeof value !== 'object' || value === null || !('mode' in value) || !('fields' in value)
    || (value.mode !== 'all' && value.mode !== 'selected') || !Array.isArray(value.fields)) return false;
  const used = new Set<string>();
  for (const field of value.fields) {
    if (!field || typeof field !== 'object' || !isPointer(field.path) || used.has(field.path)
      || (field.label !== undefined && typeof field.label !== 'string')) return false;
    if (field.format === 'ratio') {
      if (field.maxPath !== undefined && !isPointer(field.maxPath)) return false;
    } else if (field.format === 'list') {
      if (!Array.isArray(field.itemPaths) || !field.itemPaths.every(isPointer) || new Set(field.itemPaths).size !== field.itemPaths.length) return false;
    } else if (field.format !== 'value') return false;
    used.add(field.path);
  }
  return true;
}

export function parseDialogueDataJson(text: string): { value: unknown; error?: string } {
  if (!text.trim()) return { value: undefined };
  try {
    return { value: JSON.parse(text.replace(unquotedKeys, (match, prefix?: string, key?: string) =>
      key === undefined ? match : prefix + JSON.stringify(key))) };
  } catch {
    return { value: undefined, error: 'JSON 格式有误' };
  }
}

const decodeToken = (token: string) => token.replaceAll('~1', '/').replaceAll('~0', '~');
export const appendDataPointer = (path: string, token: string) => path + '/' + token.replaceAll('~', '~0').replaceAll('/', '~1');
export const dataPointerLabel = (path: string) => path === '' ? '根数据' : decodeToken(path.slice(path.lastIndexOf('/') + 1));

export function readDataPointer(value: unknown, path: string): unknown {
  if (!isPointer(path)) return undefined;
  if (!path) return value;
  for (const raw of path.slice(1).split('/')) {
    const key = decodeToken(raw);
    if (typeof value !== 'object' || value === null || (Array.isArray(value) && !/^(0|[1-9]\d*)$/.test(key))
      || !Object.hasOwn(value, key)) return undefined;
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}

export function formatDialogueDataText(text: string, mode: DialogueDataRenderMode = 'text', display?: DialogueDataFieldDisplay): {
  text: string; error?: string;
} {
  if (mode === 'text') return { text };
  const { value, error } = parseDialogueDataJson(text);
  if (error) return display?.mode === 'selected'
    ? { text: '', error: error + '，请修正原始文本。' }
    : { text, error: error + '，卡片暂时显示原始文本。' };
  if (value === undefined) return { text: '' };
  if (display?.mode !== 'selected') {
    return { text: value !== null && typeof value === 'object' && !Array.isArray(value)
      ? Object.entries(value).map(([key, item]) => `${key}:${formatValue(item)}`).join('\n')
      : formatValue(value) };
  }
  const lines: string[] = [];
  for (const field of display.fields) {
    const item = readDataPointer(value, field.path);
    if (item === undefined) continue;
    const label = field.label?.trim() || dataPointerLabel(field.path);
    if (field.format === 'list') {
      if (!Array.isArray(item) || !field.itemPaths.length) continue;
      const rows = item.flatMap(value => {
        const cells = field.itemPaths.flatMap(path => {
          const cell = readDataPointer(value, path);
          return cell === undefined || (cell !== null && typeof cell === 'object') ? [] : [path === '' ? formatValue(cell) : `${dataPointerLabel(path)}:${formatValue(cell)}`];
        });
        return cells.length ? ['  ' + cells.join(' · ')] : [];
      });
      if (rows.length) {
        lines.push(label + ':');
        for (const row of rows) lines.push(row);
      }
    } else if (field.format === 'ratio') {
      const max = field.maxPath === undefined ? undefined : readDataPointer(value, field.maxPath);
      if (max !== undefined && [item, max].every(value => value === null || typeof value !== 'object')) lines.push(`${label}:${formatValue(item)} / ${formatValue(max)}`);
    } else if (item === null || typeof item !== 'object') {
      lines.push(`${label}:${formatValue(item)}`);
    }
  }
  return { text: lines.join('\n') };
}
