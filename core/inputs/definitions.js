// Shared TOML declarations for dialogue, skill effects and the Node storage validator.
import { parse, stringify } from 'smol-toml';
import { parseStructuredValue } from './structured.js';
import { compile, run, scope } from './expression.js';
import { derive, validSeed } from '../random/random.js';

function table(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date);
}

function binding(value) {
  const spec = table(value) ? value : { default: value, type: Number.isSafeInteger(value) ? 'integer' : typeof value };
  const memory = Object.hasOwn(spec,'key');
  const unknown = Object.keys(spec).find(key => !(memory ? ['key','path'] : ['type','format','default','ref','random']).includes(key));
  if (unknown) throw Error('未知字段 ' + unknown);
  if (memory) {
    const { key, path = [] } = spec;
    if (typeof key !== 'string' || !key.trim()) throw Error('key 需要非空的共享内存名称。');
    const fields = typeof path === 'string' ? (path ? path.split('.') : []) : path;
    if (!Array.isArray(fields) || fields.some(item => typeof item !== 'string' || !item.trim()))
      throw Error('path 需要点分路径或字符串数组。');
    return { key, path: fields };
  }
  const type = spec.format ?? spec.type;
  const { ref = false, random } = spec;
  const format = type === 'toml' || type === 'json' ? type : undefined;
  if (spec.format !== undefined && (!format || spec.type && !['string',format].includes(spec.type)))
    throw Error('format 仅兼容旧版 json/toml 声明');
  if (typeof ref !== 'boolean' || !['integer','number','string','boolean','json','toml'].includes(type))
    throw Error('需要 integer、number、string、boolean、json 或 toml 类型');
  if (ref && (format || type === 'number' || random !== undefined || spec.default !== undefined))
    throw Error('共享变量引用仅支持 integer、boolean、string，不能设置默认值或随机规则');
  if (random !== undefined) {
    if (typeof random !== 'string') throw Error('随机规则需要表达式文本');
    const tree = compile(random);
    if (tree.body.length !== 1 || tree.body[0].type !== 'ExpressionStatement') throw Error('随机规则需要单个表达式');
  }
  const result = {source:'input', kind:ref ? 'shared-variable' : 'value', valueType:format ? 'string' : type,
    ...(format ? {format} : {}), ...(random !== undefined ? {random} : {})};
  if (spec.default !== undefined) result.defaultValue = checkedValue(result,spec.default).raw;
  return result;
}

export function normalizeInputs(definitions = {}) {
  if (!table(definitions)) throw Error('inputs 必须是表');
  return Object.fromEntries(Object.entries(definitions).map(([name,spec]) => {
    if (!/^[\p{L}\p{N}_-]{1,64}$/u.test(name)) throw Error('变量名无效 ' + name);
    try { return [name,binding(spec)]; }
    catch (e) { throw Error('输入 ' + name + ' · ' + e.message); }
  }));
}

export function parseDeclarations(text) {
  const raw = parse(text);
  if (Object.keys(raw).some(key => key !== 'inputs')) throw Error('请在 [inputs] 下声明输入，中文名称加双引号。');
  return normalizeInputs(raw.inputs);
}

/** @returns {Record<string,Record<string,unknown>>} */
export function inputTables(bindings) {
  return Object.fromEntries(Object.entries(bindings).filter(([,b]) => !b.local).map(([name,b]) => {
    if (b.source !== 'input') return [name,{key:b.key,...(b.path.length ? {path:b.path.some(p=>p.includes('.')) ? b.path : b.path.join('.')} : {})}];
    return [name,{type:b.format ?? b.valueType,...(b.kind === 'shared-variable' ? {ref:true} : {}),
      ...(b.random !== undefined ? {random:b.random} : {}),...(b.defaultValue !== undefined ? {default:b.defaultValue} : {})}];
  }));
}

export function isScalar(type,value) {
  if (type === 'integer') return Number.isSafeInteger(value);
  if (type === 'number') return Number.isFinite(value);
  return typeof value === type && (type === 'boolean' || type === 'string' && value.length <= 256);
}

function checkedValue(b,value) {
  if (!b.format) {
    if (!isScalar(b.valueType,value)) throw Error('需要 ' + b.valueType);
    return {raw:value, value};
  }
  if (typeof value !== 'string' && !Array.isArray(value) && !table(value)) throw Error('需要对象或数组');
  const raw = typeof value === 'string' ? value : b.format === 'json' ? JSON.stringify(value) : stringify(value);
  if (raw.length > 32768) throw Error('结构化输入超过 32768 字符');
  const data = parseStructuredValue(raw,b.format);
  if (!data.value || typeof data.value !== 'object') throw Error('需要有效的 ' + b.format.toUpperCase() + ' 对象或数组');
  return {raw, value:data.value};
}

export function isReference(value) {
  return value?.kind === 'shared-variable' && typeof value.variableId === 'string' && !!value.variableId &&
    typeof value.read === 'function';
}

// Resolve once per session/plan. References retain their accessor; random inputs never consume the script cursor.
export function resolveInput(name,b,supplied = {},seed = 1) {
  const provided = Object.hasOwn(supplied,name);
  let value = provided ? supplied[name] : b.defaultValue;
  if (b.kind === 'shared-variable') {
    if (!isReference(value) || value.valueType !== b.valueType) throw Error('需要 ' + b.valueType + ' 共享变量引用');
    return {raw:value, read:()=>checkedValue(b,value.read()).value};
  }
  if (!provided && b.random !== undefined) {
    value = run(compile(b.random),scope(null,{PI:Math.PI}),{seed:derive(validSeed(seed),'input:'+name),expression:true});
  }
  return checkedValue(b,value);
}

// Preview values stand in for live references only inside the standalone effect editor.
export function bindInputs(definitions = {}, supplied = {}, seed = 1, options = {}) {
  validSeed(seed);
  if (!table(supplied)) throw Error('输入必须是具名数据表');
  const bindings = normalizeInputs(definitions);
  const input = Object.create(null);
  for (const key of Object.keys(supplied)) if (!Object.hasOwn(bindings,key)) throw Error('未声明输入 '+key);
  for (const [name,b] of Object.entries(bindings)) {
    try {
      const has = Object.hasOwn(supplied,name);
      let read;
      if (b.source !== 'input') {
        if (options.preview) input[name] = has ? supplied[name] : 0;
        else {
          if (typeof options.readMemory !== 'function') throw Error('缺少 readMemory');
          read = () => options.readMemory(b.key,b.path);
        }
      } else if (options.preview && b.kind === 'shared-variable' && !isReference(supplied[name])) {
        input[name] = checkedValue(b,has ? supplied[name] : b.valueType === 'string' ? '' : b.valueType === 'boolean' ? false : 0).value;
      } else if (options.preview && !has && b.defaultValue === undefined && b.random === undefined) {
        input[name] = b.format ? {} : b.valueType === 'string' ? '' : b.valueType === 'boolean' ? false : 0;
      } else {
        const result = resolveInput(name,b,supplied,seed);
        if (result.read) read = result.read;
        else input[name] = result.value;
      }
      if (read) Object.defineProperty(input,name,{enumerable:true, get() {
        const value = read();
        if (value !== null && !['string','boolean'].includes(typeof value) && !Number.isFinite(value))
          throw Error('输入 ' + name + ' 需要可读的标量');
        return value;
      }});
    } catch (e) { throw Error('输入 ' + name + ' · ' + e.message); }
  }
  return input;
}

const quote = (s) => JSON.stringify(s).replace(/\u007f/g,'\\u007f');
function literal(value) {
  if (typeof value !== 'string') return JSON.stringify(value);
  if (value.includes('\n') && !/'''|'\s*$|[\r\u0000-\u0008\u000b-\u001f\u007f]/.test(value))
    return "'''\n" + value + "'''";
  return quote(value);
}

export function formatBindings(bindings) {
  const rows = [];
  for (const [name,fields] of Object.entries(inputTables(bindings))) {
    const alias = /^[a-zA-Z0-9_-]+$/.test(name) ? name : quote(name);
    if (rows.length) rows.push('');
    rows.push('[inputs.' + alias + ']');
    for (const [key,value] of Object.entries(fields)) rows.push(key + ' = ' + literal(value));
  }
  return (rows.join('\n') || '[inputs]') + '\n';
}
