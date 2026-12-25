import { useMemo, useRef, useState, type Ref } from 'react';
import { dialogueTextVariableNames, findDialogueTextBinding, isDialogueTextVariableName, type DialogueTextBindings } from '@/core/dialogue-map';
import { parseDialogueDataValue } from '@/core/dialogue-map/dialogueDataText';
import { bindingSource, parseBindings } from '@/core/dialogue-map/dialogueBindingsToml';
import { dialogueRuleCatalog } from './dialogueRuleCatalog';

const emptyBindings: DialogueTextBindings = {};
const example = `[inputs]
status = { key = "dungeon.session", path = "status" }
tileX = { key = "dungeon.player-state", path = "playerPosition.tileX" }
"幸运" = { type = "integer", random = "randomInt(1, 6)" }
"玩家" = { type = "string" }
"积分" = { type = "integer", ref = true }

[inputs."商店"]
type = "toml"
default = '''
goods = ["火把", "绷带"]
'''`;

function BindingPreview({ bindings }: { bindings: DialogueTextBindings }) {
  const entries = Object.entries(bindings);
  return <div className="bindings-preview" aria-label="变量预览">
    {entries.length === 0 && <small>尚未声明变量，在 [inputs] 下输入即可预览。</small>}
    {entries.map(([name,b]) => {
      const input = b.source === 'input';
      const type = input ? b.format?.toUpperCase() ?? ({ integer:'整数', number:'数值', boolean:'布尔', string:'文本' })[b.valueType] : '';
      const kind = !input ? '共享内存' : b.kind === 'shared-variable' ? '共享引用' : '固定值';
      const memory = !input && dialogueRuleCatalog.memories.find(item => item.key === b.key);
      const field = memory && memory.fields.find(f => f.path.join('.') === b.path.join('.'));
      const data = input && b.format && typeof b.defaultValue === 'string' ? parseDialogueDataValue(b.defaultValue,b.format) : undefined;
      return <div className="binding-row" key={name}>
        <div><code>{'{' + name + '}'}</code><small>{kind} · {input ? type : (field && field.valueType) || '运行时读取'}</small></div>
        {input && b.random && <code>随机 · {b.random}</code>}
        {!input ? <span>{b.key}{b.path.length ? ' → ' + b.path.join('.') : ' → 根值'}</span>
          : data ? <details><summary>默认数据</summary><pre>{JSON.stringify(data.value,null,2)}</pre></details>
          : <span>{b.defaultValue === undefined ? b.random ? '可传值覆盖' : '调用时传入' : '默认值 ' + JSON.stringify(b.defaultValue)}</span>}
      </div>;
    })}
  </div>;
}

export function DialogueTextBindingsEditor({ bindings = emptyBindings, source, invalid, onChange, onInvalid, panelRef }: {
  bindings?: DialogueTextBindings; source?: string; invalid?: string;
  onChange(bindings: DialogueTextBindings, text: string): void; onInvalid(value?: string): void; panelRef: Ref<HTMLDetailsElement>;
}) {
  const [large,setLarge] = useState(false);
  const text = useMemo(() => invalid ?? bindingSource(bindings,source), [bindings,source,invalid]);
  const error = useMemo(() => {
    try { parseBindings(text); return ''; }
    catch (e) { return e instanceof Error ? e.message : String(e); }
  },[text]);
  function update(next: string) {
    let parsed;
    try { parsed = parseBindings(next); }
    catch { onInvalid(next); return; }
    if (invalid !== undefined) onInvalid();
    onChange(parsed,next);
  }
  return <details className="create-preset" ref={panelRef}>
    <summary>文本变量与入参（{Object.keys(bindings).length}）{error && ' · 格式有误'}</summary>
    <div className={'create-preset__body bindings-editor' + (large ? ' is-expanded' : '')}
      onKeyDown={e => { if (large && e.key === 'Escape') { e.preventDefault(); setLarge(false); } }}>
      <div className="bindings-heading"><strong>入参定义 · TOML</strong>
        <button type="button" onClick={() => setLarge(!large)}>{large ? '收起' : '放大编辑'}</button></div>
      <textarea aria-label="文本变量与入参 TOML" rows={large ? 18 : 9} spellCheck={false} aria-invalid={!!error}
        value={text} onChange={event => update(event.target.value)} />
      {error && <div role="alert"><div>{error}</div>
        {invalid !== undefined && <button type="button" onClick={() => onInvalid()}>恢复上次有效文本</button>}</div>}
      <details className="bindings-guide"><summary>写法示例与共享内存字段</summary>
        <pre>{example}</pre>
        <small>中文名称加双引号。常量可直接写值，必填项声明 type，引用加 ref = true。支持 integer、number、boolean、string、json、toml。</small>
        {dialogueRuleCatalog.memories.map(item => <div key={item.key}><code>{item.key}</code>
          <div>{item.fields.map(f => f.path.join('.')).join(' · ')}</div></div>)}
      </details>
      <strong>{error ? '上次有效配置' : '实时预览'} · {Object.keys(bindings).length} 项</strong>
      <BindingPreview bindings={bindings} />
    </div>
  </details>;
}

export function DialogueLineTextEditor({ text, bindings = emptyBindings, onChange, manage, label = '对白内容', rows = 7, showMissing = true }: {
  text: string; bindings?: DialogueTextBindings; onChange(text: string): void; manage(): void; label?: string; rows?: number; showMissing?: boolean;
}) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [name, setName] = useState('');
  const [fieldPath, setFieldPath] = useState('');
  const binding = findDialogueTextBinding(bindings, name);
  const structured = binding?.source === 'input' && binding.format;
  const path = fieldPath.trim();
  const canInsert = !!binding && (!structured || (path !== '' && path.split('.').every(isDialogueTextVariableName)));
  const missing = showMissing ? dialogueTextVariableNames(text).filter(id => !findDialogueTextBinding(bindings, id)) : [];
  const insert = () => {
    const field = textarea.current;
    if (!field || !canInsert) return;
    const start = field.selectionStart;
    const token = `{${name}${structured ? `.${path}` : ''}}`;
    onChange(text.slice(0, start) + token + text.slice(field.selectionEnd));
    requestAnimationFrame(() => { field.focus(); field.setSelectionRange(start + token.length, start + token.length); });
  };
  return <>
    <label className="field"><span>{label}</span><textarea ref={textarea} rows={rows} value={text} onChange={event => onChange(event.target.value)} /></label>
    <div className="collection-actions">
      <select aria-label="选择文本变量" value={Object.hasOwn(bindings, name) ? name : ''} onChange={event => { setName(event.target.value); setFieldPath(''); }}>
        <option value="">选择文本变量</option>
        {Object.keys(bindings).map(id => <option key={id} value={id}>{`{${id}}`}</option>)}
      </select>
      {structured && <input aria-label="变量字段路径" placeholder="例如 药水.剩余数量" value={fieldPath} onChange={event => setFieldPath(event.target.value)} />}
      <button disabled={!canInsert} onClick={insert}>插入变量</button>
      <button onClick={manage}>管理变量</button>
    </div>
    {missing.length ? <p>未绑定的文本变量：{missing.join('、')}</p> : null}
  </>;
}
