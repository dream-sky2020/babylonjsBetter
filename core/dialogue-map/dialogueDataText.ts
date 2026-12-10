import { parse as parseToml } from 'smol-toml';
import { DIALOGUE_DATA_LAYOUTS, type DialogueDataFieldDisplay, type DialogueDataRenderMode } from './dialogueMap.types.ts';

// Match whole quoted strings before considering unquoted object keys.
const unquotedKeys = /"(?:\\[\s\S]|[^"\\])*"|([,{]\s*)([\p{ID_Start}$_][\p{ID_Continue}$]*)(?=\s*:)/gu;
const pointerPattern = /^(?:\/(?:[^~/]|~[01])*)*$/;
const formatValue = (value: unknown): string => typeof value === 'string' ? value : JSON.stringify(value);
const isPointer = (value: unknown): value is string => typeof value === 'string' && (value === '' || value.startsWith('/')) && pointerPattern.test(value);

export function isDialogueDataFieldDisplay(value: unknown): value is DialogueDataFieldDisplay {
  if (typeof value !== 'object' || value === null || !('mode' in value) || !('fields' in value)
    || (value.mode !== 'all' && value.mode !== 'selected') || !Array.isArray(value.fields)) return false;
  if ('layout' in value && (typeof value.layout !== 'string' || !Object.hasOwn(DIALOGUE_DATA_LAYOUTS, value.layout))) return false;
  const used = new Set<string>();
  for (const field of value.fields) {
    if (!field || typeof field !== 'object' || !isPointer(field.path) || used.has(field.path)
      || (field.label !== undefined && typeof field.label !== 'string')) return false;
    if (field.format === 'ratio' || field.format === 'range') {
      if (field.maxPath !== undefined && !isPointer(field.maxPath)) return false;
      if (field.format === 'range' && field.minPath !== undefined && !isPointer(field.minPath)) return false;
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

function normalizeTomlValue(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'bigint' || (typeof value === 'number' && !Number.isFinite(value))) return String(value);
  if (Array.isArray(value)) return value.map(normalizeTomlValue);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalizeTomlValue(item)]));
  }
  return value;
}

export function parseDialogueDataValue(text: string, mode: Exclude<DialogueDataRenderMode, 'text'>): { value: unknown; error?: string } {
  if (mode === 'json') return parseDialogueDataJson(text);
  if (!text.trim()) return { value: undefined };
  try {
    return { value: normalizeTomlValue(parseToml(text, { integersAsBigInt: 'asNeeded' })) };
  } catch {
    return { value: undefined, error: 'TOML 格式有误' };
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

const escapeTemplateText = (text: string) => text.replace(/[\\{}]/g, '\\$&');

function templatePath(pointer: string): string {
  if (pointer === '') return '.';
  const parts = pointer.slice(1).split('/').map(decodeToken);
  return parts.every(part => /^[\p{L}\p{N}_$-]+$/u.test(part)) ? parts.join('.') : JSON.stringify(pointer);
}

/** Converts V6 presets that still store field selection and formatting rules. */
export function migrateDialogueDataDisplay(display: DialogueDataFieldDisplay): string | undefined {
  if (display.mode === 'all') return undefined;
  const fieldValue = (path: string | undefined) => path === undefined ? '—' : `{${templatePath(path)}}`;
  return display.fields.flatMap(field => {
    const label = escapeTemplateText(field.label?.trim() || dataPointerLabel(field.path));
    const item = fieldValue(field.path);
    if (field.format === 'ratio') return [`${label}:${item} / ${fieldValue(field.maxPath)}`];
    if (field.format === 'range') return [`${label}:${item} [${fieldValue(field.minPath)}, ${fieldValue(field.maxPath)}]`];
    if (field.format === 'list') {
      if (!field.itemPaths.length) return [];
      const cells = field.itemPaths.map(path => path === '' ? fieldValue(path) : `${escapeTemplateText(dataPointerLabel(path))}:${fieldValue(path)}`);
      return [`${label}:`, `{#${templatePath(field.path)}}`, '  ' + cells.join(' · '), '{/}'];
    }
    return [`${label}:${item}`];
  }).join('\n');
}

function readTemplatePath(value: unknown, path: string): unknown {
  if (path === '.') return value;
  if (path.startsWith('"')) {
    try {
      const pointer: unknown = JSON.parse(path);
      return isPointer(pointer) ? readDataPointer(value, pointer) : undefined;
    } catch {
      return undefined;
    }
  }
  if (!/^[\p{L}\p{N}_$-]+(?:\.[\p{L}\p{N}_$-]+)*$/u.test(path)) return undefined;
  return readDataPointer(value, '/' + path.replaceAll('.', '/'));
}

function renderDataTemplate(template: string, value: unknown): { text: string; error?: string } {
  const missing = new Set<string>();
  const lines = template.split(/\r?\n/);
  const output: string[] = [];
  const interpolate = (line: string, context: unknown, prefix = '') =>
    line.replace(/\\([\\{}])|\{\s*("(?:\\.|[^"\\])*"|[^{}]+?)\s*\}/g, (_match, literal: string | undefined, path: string) => {
      if (literal !== undefined) return literal;
      const item = readTemplatePath(context, path);
      if (item !== undefined) return formatValue(item);
      missing.add(prefix + path);
      return '—';
    });

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const block = /^\{#(.+)\}$/.exec(line.trim());
    if (!block) {
      if (line.trim() === '{/}') return { text: output.join('\n'), error: '显示模板中的 {/} 缺少对应的列表起始行。' };
      output.push(interpolate(line, value));
      continue;
    }
    const path = block[1].trim();
    const items = readTemplatePath(value, path);
    const body: string[] = [];
    while (++index < lines.length && lines[index].trim() !== '{/}') body.push(lines[index]);
    if (index === lines.length) return { text: output.join('\n'), error: `显示模板中的列表「${path}」缺少结束行 {/}。` };
    if (Array.isArray(items)) {
      items.forEach((item, itemIndex) => {
        for (const row of body) output.push(interpolate(row, item, `${path}.${itemIndex}.`));
      });
    } else {
      missing.add(path);
    }
  }
  const text = output.join('\n');
  return missing.size ? { text, error: `显示模板中找不到字段或列表「${[...missing].join('、')}」。` } : { text };
}

export function formatDialogueDataText(text: string, mode: DialogueDataRenderMode = 'text', template?: string): {
  text: string; error?: string;
} {
  if (mode === 'text') return template === undefined ? { text } : renderDataTemplate(template, text);
  const { value, error } = parseDialogueDataValue(text, mode);
  if (error) return template !== undefined
    ? { text: '', error: error + '，请修正属性配置。' }
    : { text, error: error + '，卡片暂时显示原始文本。' };
  if (template !== undefined) return renderDataTemplate(template, value);
  if (value === undefined) return { text: '' };
  return { text: value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.entries(value).map(([key, item]) => `${key}:${formatValue(item)}`).join('\n')
    : formatValue(value) };
}
