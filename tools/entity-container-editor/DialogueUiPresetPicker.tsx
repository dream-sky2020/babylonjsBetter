import { useEffect, useState } from 'react';
import { dialogueEntryHasChoices } from '@/core/dialogue-map/dialogueMap';
import { MAX_DIALOGUE_DATA_INPUT_LENGTH } from '@/core/dialogue-map/dialogueMap.types';
import { loadDialogueEditorDocumentLibrary } from '@/core/dialogue-map/dialogueMapPresetRepository';
import { loadDialoguePreviewPresetLibrary } from '@/core/dialogue-preview/dialoguePreviewPresetRepository';
import { getDialogueUiOptions } from '@/core/dialogue-preview/dialogueUiCompatibility';
import type { IComponent } from '@/core/entity';
import type { ISharedVariableComponent } from '@/core/entity/components/shared-variable.component';
import { isSharedVariableValueOfType } from '@/core/entity/components/shared-variable.component';
import type { InteractionInput, InteractionInputs } from '@/core/entity/components/event.component';
import type { IEventComponent } from '@/core/entity/components/event.component';

function loadCatalog() {
  return Promise.all([loadDialogueEditorDocumentLibrary(), loadDialoguePreviewPresetLibrary()]);
}
let catalogRequest: ReturnType<typeof loadCatalog> | undefined;

export function DialogueUiPresetPicker({ component, label, onChange, variables, onInputsChange }: {
  component: IComponent;
  label: string;
  onChange(value: string | undefined): void;
  variables?: ReadonlyMap<string, ISharedVariableComponent>;
  onInputsChange?(inputs: InteractionInputs): void;
}) {
  const action = (component as IEventComponent).action;
  const [catalog, setCatalog] = useState<Awaited<ReturnType<typeof loadCatalog>>>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const request = catalogRequest ??= loadCatalog().catch(error => { catalogRequest = undefined; throw error; });
    void request.then(value => { if (active) setCatalog(value); }, error => {
      if (active) setError(error instanceof Error ? error.message : String(error));
    });
    return () => { active = false; };
  }, []);

  if (action?.type !== 'dialogue') return null;
  const story = catalog?.[0][action.presetKey];
  const options = getDialogueUiOptions(catalog?.[1] ?? {}, !!story && dialogueEntryHasChoices(story, action.entryNodeId));
  const key = action.uiPresetKey ?? '';
  const selected = options.find(option => option.key === key);
  const issue = error || (key && catalog ? selected ? selected.issues.join('；') : `UI 预设不存在：${key}` : '');
  const setInput = (name: string, value?: InteractionInput) => {
    const next = { ...action.inputs };
    if (value === undefined) delete next[name]; else next[name] = value;
    onInputsChange?.(next);
  };
  return <><label><span>{label}</span><select aria-label={label} value={key} disabled={!catalog} onChange={event => onChange(event.target.value || undefined)}>
    <option value="">沿用对话模块的 UI 预设</option>
    {key && !selected && <option value={key} disabled>{catalog ? `${key}（不存在）` : key}</option>}
    {options.map(({ key, name, issues }) => <option key={key} value={key} disabled={!!issues.length}>{name} · {key}{issues.length ? `（${issues.join('；')}）` : ''}</option>)}
  </select>{issue && <small>{issue}</small>}</label>
  {variables && onInputsChange && Object.entries(story?.textVariables ?? {}).map(([name, binding]) => {
    if (binding.source !== 'input') return null;
    const value = action.inputs && Object.hasOwn(action.inputs, name) ? action.inputs[name] : undefined;
    if (binding.kind === 'shared-variable') {
      const variableId = typeof value === 'object' ? value.variableId : '';
      const available = [...variables.values()].filter(variable => variable.valueType === binding.valueType);
      return <label key={name}><span>{name} · 共享变量引用</span><select value={variableId} onChange={event =>
        setInput(name, event.target.value ? { kind: 'shared-variable', variableId: event.target.value } : undefined)}>
        <option value="">由交互调用方提供</option>
        {variableId && !available.some(variable => variable.variableId === variableId) && <option value={variableId} disabled>{variableId}（不可用）</option>}
        {available.map(variable => <option key={variable.variableId} value={variable.variableId}>{variable.label ?? variable.variableId}</option>)}
      </select></label>;
    }
    if (binding.format) return <label key={name}><span>{name} · {binding.format.toUpperCase()}</span>
      <textarea rows={5} maxLength={MAX_DIALOGUE_DATA_INPUT_LENGTH} placeholder="默认值或调用方传入"
        value={typeof value === 'string' ? value : ''}
        onChange={event => setInput(name, event.target.value || undefined)} />
    </label>;
    return <label key={name}><span>{name} · 固定值</span>
      {binding.valueType === 'boolean' ? <select value={typeof value === 'boolean' ? String(value) : ''} onChange={event =>
        setInput(name, event.target.value === '' ? undefined : event.target.value === 'true')}>
        <option value="">默认值或调用方传入</option><option value="true">真</option><option value="false">假</option>
      </select> : <input type={binding.valueType === 'integer' ? 'number' : 'text'} step={1} maxLength={256}
        placeholder="默认值或调用方传入" value={isSharedVariableValueOfType(binding.valueType, value) ? String(value) : ''}
        onChange={event => {
          const next = binding.valueType === 'integer' ? event.target.valueAsNumber : event.target.value;
          if (event.target.value === '') setInput(name);
          else if (isSharedVariableValueOfType(binding.valueType, next)) setInput(name, next);
        }} />}
    </label>;
  })}
  {story && onInputsChange && Object.keys(action.inputs ?? {}).filter(name =>
    !story.textVariables || !Object.hasOwn(story.textVariables, name) || story.textVariables[name].source !== 'input')
    .map(name => <div key={name}><span>{name} · 此预设没有该入参</span>
      <button type="button" onClick={() => setInput(name)}>移除绑定</button></div>)}
  </>;
}
