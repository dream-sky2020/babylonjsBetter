import { useId, useRef, useState, type Ref } from 'react';
import { dialogueTextVariableNames, findDialogueTextBinding, isDialogueTextVariableName, MAX_DIALOGUE_DATA_INPUT_LENGTH, type DialogueTextBindings } from '@/core/dialogue-map';
import { defaultSharedVariableValue, type SharedVariableType } from '@/core/entity/components/shared-variable.component';
import { dialogueRuleCatalog } from './dialogueRuleCatalog';

const emptyBindings: DialogueTextBindings = {};

export function DialogueTextBindingsEditor({ bindings = emptyBindings, onChange, panelRef }: {
  bindings?: DialogueTextBindings; onChange(bindings: DialogueTextBindings): void; panelRef: Ref<HTMLDetailsElement>;
}) {
  const [name, setName] = useState('');
  const keyOptions = useId();
  const alias = name.trim();
  return <details className="create-preset" ref={panelRef}>
    <summary>文本变量与入参（{Object.keys(bindings).length}）</summary>
    <div className="create-preset__body">
      <label className="field"><span>变量名称</span><input value={name} placeholder="例如 石障计数" onChange={event => setName(event.target.value)} /></label>
      <button disabled={!isDialogueTextVariableName(alias) || Object.hasOwn(bindings, alias)} onClick={() => {
        onChange({ ...bindings, [alias]: { key: '', path: [] } });
        setName('');
      }}>添加变量绑定</button>
      <datalist id={keyOptions}>{dialogueRuleCatalog.memories.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}</datalist>
      {Object.entries(bindings).map(([id, binding]) => <fieldset key={id} className="dialogue-rule-value">
        <legend>{`{${id}}`}</legend>
        <label className="field"><span>变量来源</span><select value={binding.source === 'input' ? binding.kind : 'memory'} onChange={event => {
          const kind = event.target.value;
          onChange({ ...bindings, [id]: kind === 'memory' ? { key: '', path: [] }
            : { source: 'input', kind: kind === 'value' ? 'value' : 'shared-variable', valueType: 'integer' } });
        }}><option value="memory">固定共享内存绑定</option><option value="value">外部固定值</option>
          <option value="shared-variable">外部共享变量引用</option></select></label>
        {binding.source === 'input' ? <>
          <label className="field"><span>入参类型</span><select value={binding.valueType} onChange={event =>
            onChange({ ...bindings, [id]: { ...binding, valueType: event.target.value as SharedVariableType, defaultValue: undefined, format: undefined } })}>
            <option value="integer">整数</option><option value="boolean">布尔值</option><option value="string">字符串</option>
          </select></label>
          {binding.kind === 'value' && binding.valueType === 'string' && <label className="field"><span>文本格式</span>
            <select value={binding.format ?? ''} onChange={event => {
              const value = event.target.value;
              const format: 'json' | 'toml' | undefined = value === 'json' || value === 'toml' ? value : undefined;
              onChange({ ...bindings, [id]: { ...binding, format, defaultValue: undefined } });
            }}><option value="">普通文本</option><option value="json">JSON</option><option value="toml">TOML</option></select>
          </label>}
          {binding.format && <p>在对白或公式中使用 <code>{`{${id}.字段}`}</code>，数组下标从 0 开始。</p>}
          {binding.kind === 'value' && <label><input type="checkbox" checked={binding.defaultValue !== undefined} onChange={event =>
            onChange({ ...bindings, [id]: { ...binding, defaultValue: event.target.checked ? defaultSharedVariableValue(binding.valueType) : undefined } })} />使用默认值</label>}
          {binding.defaultValue !== undefined && (binding.valueType === 'boolean'
            ? <label><input type="checkbox" checked={binding.defaultValue === true} onChange={event =>
              onChange({ ...bindings, [id]: { ...binding, defaultValue: event.target.checked } })} />默认值</label>
            : binding.format ? <label className="field"><span>默认值</span><textarea rows={5} maxLength={MAX_DIALOGUE_DATA_INPUT_LENGTH}
              value={String(binding.defaultValue)} onChange={event =>
                onChange({ ...bindings, [id]: { ...binding, defaultValue: event.target.value } })} /></label>
            : <label className="field"><span>默认值</span><input type={binding.valueType === 'integer' ? 'number' : 'text'} step={1}
              value={String(binding.defaultValue)} maxLength={256} onChange={event => {
                const value = binding.valueType === 'integer' ? event.target.valueAsNumber : event.target.value;
                if (typeof value === 'string' || Number.isSafeInteger(value)) onChange({ ...bindings, [id]: { ...binding, defaultValue: value } });
              }} /></label>)}
        </> : <>
        <label className="field"><span>共享内存 Key</span><input list={keyOptions} value={binding.key} onChange={event =>
          onChange({ ...bindings, [id]: { ...binding, key: event.target.value } })} /></label>
        <label className="field"><span>字段路径（留空读取根值）</span><input value={binding.path.join('.')} onChange={event =>
          onChange({ ...bindings, [id]: { ...binding, path: event.target.value ? event.target.value.split('.') : [] } })} /></label>
        </>}
        <button onClick={() => onChange(Object.fromEntries(Object.entries(bindings).filter(([key]) => key !== id)))}>删除绑定</button>
      </fieldset>)}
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
