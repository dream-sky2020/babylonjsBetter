import { useEffect, useState } from 'react';
import { dialogueEntryHasChoices } from '@/core/dialogue-map/dialogueMap';
import { MAX_DIALOGUE_DATA_INPUT_LENGTH } from '@/core/dialogue-map/dialogueMap.types';
import { loadDialogueEditorDocumentLibrary } from '@/core/dialogue-map/dialogueMapPresetRepository';
import { loadDialoguePreviewPresetLibrary } from '@/core/dialogue-preview/dialoguePreviewPresetRepository';
import { getDialogueUiOptions } from '@/core/dialogue-preview/dialogueUiCompatibility';
import type { IComponent } from '@/core/entity';
import type { ISharedVariableComponent } from '@/core/entity/components/shared-variable.component';
import { isScalar } from '@/core/inputs/definitions';
import type { InteractionInput, InteractionInputs } from '@/core/entity/components/event.component';
import type { IEventComponent } from '@/core/entity/components/event.component';
import type { DungeonMapDocumentV2 } from '@/core/map-document/dungeonMapDocument.types';
import { componentRegistry } from './entityDefinitionCatalog';

function loadCatalog() {
  return Promise.all([loadDialogueEditorDocumentLibrary(), loadDialoguePreviewPresetLibrary()]);
}
let catalogRequest: ReturnType<typeof loadCatalog> | undefined;

export function DialogueUiPresetPicker({ component, label, onChange, variables, onInputsChange, map, ownerId }: {
  component: IComponent;
  label: string;
  onChange(value: string | undefined): void;
  variables?: ReadonlyMap<string, ISharedVariableComponent>;
  onInputsChange?(inputs: InteractionInputs): void;
  map?: DungeonMapDocumentV2;
  ownerId?: string;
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
      const variableId = typeof value === 'object' && value.kind === 'shared-variable' ? value.variableId : '';
      const available = [...variables.values()].filter(variable => variable.valueType === binding.valueType);
      return <label key={name}><span>{name} · 共享变量引用</span><select value={variableId} onChange={event =>
        setInput(name, event.target.value ? { kind: 'shared-variable', variableId: event.target.value } : undefined)}>
        <option value="">由交互调用方提供</option>
        {variableId && !available.some(variable => variable.variableId === variableId) && <option value={variableId} disabled>{variableId}（不可用）</option>}
        {available.map(variable => <option key={variable.variableId} value={variable.variableId}>{variable.label ?? variable.variableId}</option>)}
      </select></label>;
    }
    const field = typeof value === 'object' && value.kind === 'entity-component-field' ? value : undefined;
    const setSource = (source: string, entityId?: string) => {
      if (source === 'literal') { setInput(name); return; }
      const targetId = source === 'specified' ? entityId ?? map?.entities.find(item => item.id !== ownerId && item.enabled !== false)?.id ?? ownerId ?? '' : ownerId;
      const types = Object.entries(map?.components ?? {}).filter(([, rows]) =>
        rows.some(row => row.entityId === targetId && row.enabled !== false)).map(([type]) => type);
      const component = types.includes('entity-data') ? 'entity-data' : types[0] ?? 'entity-data';
      setInput(name, {
        kind: 'entity-component-field', component, path: [binding.format === 'toml' ? 'toml' : 'text'],
        ...(source === 'specified' ? { entity: 'specified', entityId: targetId ?? '' } : { entity: 'interaction-owner' }),
      });
    };
    const source = map && <label><span>{name} · 入参来源</span>
      <select value={field?.entity ?? 'literal'} onChange={event => setSource(event.target.value)}>
        <option value="literal">固定值或默认值</option>
        <option value="interaction-owner">交互规则所属实体</option>
        <option value="specified">指定实体</option>
      </select></label>;
    if (field) {
      const targetId = field.entity === 'specified' ? field.entityId : ownerId;
      const components = Object.entries(map?.components ?? {}).filter(([, rows]) =>
        rows.filter(row => row.entityId === targetId && row.enabled !== false).length === 1).map(([type]) => type);
      const component = (map?.components[field.component] ?? []).find(row => row.entityId === targetId && row.enabled !== false);
      const paths = new Set(componentRegistry.get(field.component)?.fields.map(item => item.path) ?? []);
      for (const [key, entry] of Object.entries(component ?? {})) {
        if (typeof entry === 'string' || typeof entry === 'number' || typeof entry === 'boolean') paths.add(key);
      }
      const path = field.path.join('.');
      return <fieldset key={name}><legend>{name}</legend>{source}
        {field.entity === 'specified' && <label><span>指定实体</span><select value={field.entityId}
          onChange={event => setSource('specified', event.target.value)}>
          {!map?.entities.some(item => item.id === field.entityId) && <option value={field.entityId}>{field.entityId}（不可用）</option>}
          {map?.entities.filter(item => item.enabled !== false || item.id === field.entityId).map(item =>
            <option key={item.id} value={item.id}>{item.name ?? item.id} · {item.id}</option>)}
        </select></label>}
        <label><span>组件</span><select value={field.component} onChange={event => {
          const component = event.target.value;
          const firstPath = componentRegistry.get(component)?.fields[0]?.path ?? 'text';
          setInput(name, { ...field, component, path: [component === 'entity-data' && binding.format === 'toml' ? 'toml' : firstPath] });
        }}>
          {!components.includes(field.component) && <option value={field.component}>{field.component}（不可用）</option>}
          {components.map(type => <option key={type} value={type}>{componentRegistry.get(type)?.label ?? type} · {type}</option>)}
        </select></label>
        <label><span>字段路径</span><select value={path} onChange={event => setInput(name, { ...field, path: event.target.value.split('.') })}>
          {!paths.has(path) && <option value={path}>{path}（当前配置）</option>}
          {[...paths].map(key => <option key={key} value={key}>{key}</option>)}
        </select></label>
      </fieldset>;
    }
    if (binding.format) return <fieldset key={name}><legend>{name}</legend>{source}<label><span>{binding.format.toUpperCase()}</span>
      <textarea rows={5} maxLength={MAX_DIALOGUE_DATA_INPUT_LENGTH} placeholder="默认值或调用方传入"
        value={typeof value === 'string' ? value : ''}
        onChange={event => setInput(name, event.target.value || undefined)} />
    </label></fieldset>;
    return <fieldset key={name}><legend>{name}</legend>{source}<label><span>固定值</span>
      {binding.valueType === 'boolean' ? <select value={typeof value === 'boolean' ? String(value) : ''} onChange={event =>
        setInput(name, event.target.value === '' ? undefined : event.target.value === 'true')}>
        <option value="">默认值或调用方传入</option><option value="true">真</option><option value="false">假</option>
      </select> : <input type={binding.valueType === 'integer' || binding.valueType === 'number' ? 'number' : 'text'} step={binding.valueType === 'number' ? 'any' : 1} maxLength={256}
        placeholder="默认值或调用方传入" value={isScalar(binding.valueType, value) ? String(value) : ''}
        onChange={event => {
          const next = binding.valueType === 'integer' || binding.valueType === 'number' ? event.target.valueAsNumber : event.target.value;
          if (event.target.value === '') setInput(name);
          else if (isScalar(binding.valueType, next)) setInput(name, next);
        }} />}
    </label></fieldset>;
  })}
  {story && onInputsChange && Object.keys(action.inputs ?? {}).filter(name =>
    !story.textVariables || !Object.hasOwn(story.textVariables, name) || story.textVariables[name].source !== 'input')
    .map(name => <div key={name}><span>{name} · 此预设没有该入参</span>
      <button type="button" onClick={() => setInput(name)}>移除绑定</button></div>)}
  </>;
}
