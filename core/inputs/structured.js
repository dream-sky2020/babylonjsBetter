import { parse as parseToml } from 'smol-toml';
// Match whole quoted strings before considering unquoted object keys.
const unquotedKeys = /"(?:\\[\s\S]|[^"\\])*"|([,{]\s*)([\p{ID_Start}$_][\p{ID_Continue}$]*)(?=\s*:)/gu;
export function parseInputJson(text) {
  if (!text.trim()) return { value: undefined };
  try {
    return { value: JSON.parse(text.replace(unquotedKeys, (match, prefix, key) =>
      key === undefined ? match : prefix + JSON.stringify(key))) };
  } catch {
    return { value: undefined, error: 'JSON 格式有误' };
  }
}

function normalizeTomlValue(value) {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'bigint' || (typeof value === 'number' && !Number.isFinite(value))) return String(value);
  if (Array.isArray(value)) return value.map(normalizeTomlValue);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalizeTomlValue(item)]));
  }
  return value;
}

export function parseStructuredValue(text, mode) {
  if (mode === 'json') return parseInputJson(text);
  if (!text.trim()) return { value: undefined };
  try {
    return { value: normalizeTomlValue(parseToml(text, { integersAsBigInt: 'asNeeded' })) };
  } catch {
    return { value: undefined, error: 'TOML 格式有误' };
  }
}
