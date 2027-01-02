import { CellEditor } from './CellEditor';
import { CornerEditor } from './CornerEditor';
import { PushMotionEditor } from '../shared/PushMotionEditor';
import { motionPaths } from '@/core/dungeon-actions/pushMotion';
import { CollisionBitsField } from '@/tools/entity-container-editor/CollisionBitsField';
import { VisualObjectsField } from '@/tools/entity-container-editor/VisualObjectsField';
import { switchService } from '../shared/serviceCatalog';
import { useMapPainting } from './useMapPainting';
import type { ViewportControls } from '@/core/ui/useDungeonViewport';
import { createDungeonActorAction, isDungeonActorActionType, type DungeonActorAction } from '@/core/dungeon-interaction/dungeonActorAction';
import { DungeonActorActionFields, DungeonKnownServiceParameters, DungeonServiceIdField, isKnownDungeonService } from '../shared/DungeonActionFields';
import { useMapObservation } from './useMapObservation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { InteractionDirectionPicker } from '@/tools/entity-container-editor/InteractionDirectionPicker';
import { DialogueUiPresetPicker } from '@/tools/entity-container-editor/DialogueUiPresetPicker';
import type { IVisualStateComponent } from '@/core/entity/components/visual-state.component';
import { collectDungeonSharedVariables } from '@/core/dungeon-interaction/dungeonSharedVariables';
import { defaultSharedVariableValue, type ISharedVariableComponent, type SharedVariableType } from '@/core/entity/components/shared-variable.component';
import type { IVariableTriggerComponent } from '@/core/entity/components/variable-trigger.component';
import type { IEventComponent } from '@/core/entity/components/event.component';
import { ObjectHierarchy, InspectorSection } from '@/core/ui/editor-kit';
import { DungeonMapWorkbench } from './DungeonMapWorkbench';
import { createMapBrowserIndexes, createMapOutline } from './dungeonMapOutline';
import type { DungeonMapTopologyMode } from '@/core/map';
import { resolveBatchFieldValue, type ComponentFieldSchema, type IComponent, type IEntity } from '@/core/entity';
import { componentRegistry as COMPONENT_REGISTRY, entityTypeDefinitions as ENTITY_TYPE_DEFINITIONS, entityTypeRegistry as ENTITY_TYPE_REGISTRY } from '@/tools/entity-container-editor';
import { DungeonMapCanvas } from '@/core/ui/DungeonMapCanvas';
import { DungeonMapCanvas3D } from './DungeonMapCanvas3D';
import { valueWithPath, valueAtPath, SELECTION_LIST_PREVIEW_LIMIT, selectionObjectLabel, selectionObjectId, SELECTION_MODE_LABEL, DIRECTION_LABEL, PATTERN_MODULES, PATTERN_LABELS, ENTITY_TYPE_COLORS } from './DungeonMapCanvasLabActivity';
import type { DungeonMapCanvasLabViewModel } from './DungeonMapCanvasLabActivity';

export const DungeonMapCanvasLabView = ({ model }: { model: DungeonMapCanvasLabViewModel }) => {
  const [query, setQuery] = useState('');
  const matches = (item: IComponent) => {
    const definition = COMPONENT_REGISTRY.get(item.type);
    return [item.type,item.id,item.slot,definition?.label,...(definition?.fields ?? []).map(field => field.label)]
      .join(' ').toLowerCase().includes(query.trim().toLowerCase());
  };
  useEffect(() => setQuery(''), [model.selectedEntity?.id,model.selectedComponentId]);
  const objectPanel = useRef<HTMLDetailsElement>(null);
  const componentAnchors = useRef(new Map<string, HTMLDivElement>());
  const focusComponent = (id: string) => {
    model.setSelectedComponentId(id);
    const element = componentAnchors.current.get(id);
    const heading = element?.querySelector<HTMLButtonElement>('.editor-inspector-section-heading');
    if (heading?.getAttribute('aria-expanded') === 'false') heading.click();
    requestAnimationFrame(() => element?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  };
  useEffect(() => {
    if (model.selectedEntityId && objectPanel.current) objectPanel.current.open = true;
    if (model.selectedComponentId) focusComponent(model.selectedComponentId);
  }, [model.selectedEntityId, model.selectedComponentId]);
  const percent = useRef<HTMLInputElement>(null);
  const controls = useMemo<ViewportControls>(() => ({
    navigate: () => {},
    scale: value => {
      const input = percent.current;
      if (input) {
        input.dataset.percent = String(Number((value * 100).toFixed(2)));
        if (document.activeElement !== input) input.value = input.dataset.percent + '%';
      }
    },
  }), []);
  const {
    activeBatchComponentDefinition,
    activeBatchComponents,
    activeBatchEntityGroup,
    activePreset,
    activePresetKey,
    addComponentToEntity,
    addEntityToSelection,
    availableEntityDefinitions,
    batchAddComponent,
    batchComponentCreateDefinitions,
    batchComponentDeleteDefinitions,
    batchComponentEditDefinitions,
    batchComponentGroups,
    batchComponentSlotDraft,
    batchContainerTargets,
    batchCreateEntity,
    batchDeleteComponent,
    batchEntityArchetypeDraft,
    batchEntityDefinitions,
    batchEntityGroups,
    batchEntityTargets,
    batchSetComponentField,
    cancelMutationPlan,
    canvasOuterPadding,
    canvasSelection,
    canvasSelections,
    cellSize,
    changeSelectionMode,
    cleanupGeneratedTopologyShells,
    collapsedPanelIds,
    compatibleBatchEntityGroups,
    componentTypeToAdd,
    confirmMutationPlan,
    confirmPresetKeyChange,
    copySelectedContainersJson,
    createMapPreset,
    currentLoadedLargeSelectionJson,
    deleteMapPreset,
    downloadSelectedContainersJson,
    draftMapHeight,
    draftMapWidth,
    draftTopologyMode,
    duplicateMapPreset,
    editStructure,
    edgeEditMode,
    edgeThicknessRatio,
    editableBatchComponentGroups,
    effectiveBatchComponentTypeToCreate,
    effectiveBatchComponentTypeToEdit,
    effectiveBatchEntityGroupType,
    effectiveBatchEntityTypeToCreate,
    effectiveEntityTypeToAdd,
    entityViewMode,
    fogEnabled,
    handleCanvasSelectionsChange,
    handleEntityMove,
    hasUnsavedCurrentPreset,
    largeSelectionJsonRequiresConfirmation,
    map,
    mapDocument,
    mapHeight,
    mapPresets,
    mapStore,
    mapWidth,
    minCanvasHeight,
    minCanvasWidth,
    newPresetKey,
    newPresetName,
    options,
    patternRendering,
    patterns,
    pendingMutationPlan,
    presetError,
    presetKeyDraft,
    presetMessage,
    presetReloading,
    presetSaving,
    redoMutationPlan,
    renameCurrentPreset,
    reloadCurrentPreset,
    removeComponentById,
    removeEntityById,
    removeSelectedContainer,
    reset,
    saveMapPresets,
    selectMapPreset,
    selectEntity,
    selectEntityAt,
    selectedComponentId,
    selectedContainerData,
    selectedContainersJsonText,
    selectedEntity,
    selectedEntityId,
    selectedSuite,
    selectionCountSummary,
    selectionHasTarget,
    selectionJsonCollapsed,
    selectionJsonMessage,
    selectionMode,
    setBatchComponentSlotDraft,
    setBatchComponentTypeToCreate,
    setBatchComponentTypeToEdit,
    setBatchEntityArchetypeDraft,
    setBatchEntityGroupType,
    setBatchEntityTypeToCreate,
    setCanvasOuterPadding,
    setCellSize,
    setCollapsedPanelIds,
    setComponentTypeToAdd,
    setDraftMapHeight,
    setDraftMapWidth,
    setDraftTopologyMode,
    setEdgeEditMode,
    setEdgeThicknessRatio,
    setEntityTypeToAdd,
    dimension, setDimension, contentMode, setContentMode,
    setFogEnabled,
    setMinCanvasHeight,
    setMinCanvasWidth,
    setNewPresetKey,
    setNewPresetName,
    setPatternRendering,
    setPatterns,
    setPresetKeyDraft,
    setSelectedComponentId,
    setSelectedEntityId,
    setSelectedSuite,
    setSharedEdgeThicknessRatio,
    setShowCoordinates,
    setShowGrid,
    setStructureColumnIndex,
    setStructureRowIndex,
    sharedEdgeThicknessRatio,
    showCoordinates,
    showGrid,
    structureSelection,
    suites,
    targetColumn,
    targetRow,
    toggleCollapsedId,
    toggleSelectionJson,
    topologyShellCleanupPreview,
    undoMutationPlan,
    uniqueBatchSelections,
    updateComponentById,
    updateEntityById,
    validationIssues,
  } = model;

const sharedVariables = useMemo(() => mapDocument ? collectDungeonSharedVariables(mapDocument).definitions : new Map<string, ISharedVariableComponent>(), [mapDocument]);
const renderVariableValue = (field: ComponentFieldSchema, type: SharedVariableType, value: unknown, update: (value: unknown) => void) => {
  if (type === 'boolean') return <label key={field.path} className="physics-check"><input type="checkbox" checked={value === true} onChange={event => update(event.target.checked)} /><span>{field.label}</span></label>;
  if (type === 'integer') return <label key={field.path}><span>{field.label}</span><input key={String(value)} type="number" step={1}
    min={Number.MIN_SAFE_INTEGER} max={Number.MAX_SAFE_INTEGER} defaultValue={typeof value === 'number' ? value : ''}
    onBlur={event => { if (Number.isSafeInteger(event.currentTarget.valueAsNumber)) update(event.currentTarget.valueAsNumber); }} /></label>;
  return <label key={field.path}><span>{field.label}</span><input key={String(value)} maxLength={256} defaultValue={typeof value === 'string' ? value : ''}
    onBlur={event => update(event.currentTarget.value)} /></label>;
};

const renderComponentCard = (entity: IEntity, component: IComponent) => {
    const definition = COMPONENT_REGISTRY.get(component.type);
    const entityDefinition = ENTITY_TYPE_REGISTRY.get(entity.entityType);
    const isRequired = entityDefinition?.requiredComponents?.includes(component.type) === true;
    const isAllowed = definition ? COMPONENT_REGISTRY.canAttachTo(component.type, entity.entityType) : false;
    const setField = (field: ComponentFieldSchema, value: unknown) => updateComponentById(
      entity.id, component.id, `修改 ${definition?.label ?? component.type} · ${field.label}`,
      (current) => valueWithPath(current, field.path, value),
    );
    return <div className="map-component-anchor" hidden={!matches(component)} data-component-id={component.id} data-selected={component.id === selectedComponentId} key={component.id} ref={element => {
      if (element) componentAnchors.current.set(component.id, element);else componentAnchors.current.delete(component.id);
    }}><InspectorSection className="component-card" title={definition?.label ?? component.type} subtitle={`v${component.version}`}>
      <div className="component-card__header"><span className="inspector-heading"><strong>{definition?.label ?? component.type}</strong><small>{component.type} · v{component.version}{!isAllowed ? ' · 当前 Entity 类型不允许' : ''}</small></span><label className="component-enabled"><input type="checkbox" checked={component.enabled !== false} onChange={(event) => updateComponentById(entity.id, component.id, `切换 ${definition?.label ?? component.type} 启用状态`, (current) => ({ ...current, enabled: event.target.checked }))} />启用</label></div>
      {definition ? <div className="physics-fields">
        {component.type === 'spatial-collider' && canvasSelection?.mode === 'tile' && mapDocument &&
          <CellEditor key={component.id + JSON.stringify(valueAtPath(component,'cells'))}
            grid={mapDocument.grid} anchor={canvasSelection.y * map.width + canvasSelection.x}
            value={valueAtPath(component,'cells')} change={cells => updateComponentById(entity.id,component.id,
              '修改占用范围', current => ({...current,cells}))} />}
        {definition.fields.map((field) => {
          if (field.visibleWhen) {
            const condition = field.visibleWhen, value = valueAtPath(component, condition.path);
            if ('equals' in condition ? value !== condition.equals : value === condition.notEquals) return null;
          }
          if ((component.type === 'spatial-body' || component.type === 'actor-spawn') && motionPaths.has(field.path)) {
            return field.path === 'pushMode' ? <PushMotionEditor key="push-motion" value={component}
              agent={component.type === 'spatial-body'}
              change={next => updateComponentById(entity.id, component.id, '修改推动运动', () => next as IComponent)} /> : null;
          }
          if (field.path.startsWith('openCorners.')) {
            if (field.path !== 'openCorners.northWest') return null;
            if (component.type === 'spatial-collider' && (canvasSelections[0]?.mode !== 'tile'
              || valueAtPath(component, 'response') === 'trigger')) return null;
            return <CornerEditor key="corners" value={valueAtPath(component, 'openCorners')}
              defaultOpen={component.type !== 'movement-obstacle'}
              change={openCorners => updateComponentById(entity.id, component.id, '修改四角通行',
                current => ({ ...current, openCorners }))} />;
          }
          const currentValue = valueAtPath(component, field.path);
          if (component.type === 'shared-variable' && field.path === 'valueType') {
            return <label key={field.path}><span>{field.label}</span><select value={String(currentValue)} onChange={event => {
              const valueType = event.target.value as SharedVariableType;
              updateComponentById(entity.id, component.id, '修改共享变量类型', current =>
                ({ ...current, valueType, initialValue: defaultSharedVariableValue(valueType) }));
            }}>{field.options?.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>;
          }
          if (component.type === 'shared-variable' && field.path === 'initialValue') {
            return renderVariableValue(field, component.valueType as SharedVariableType, currentValue, value => setField(field, value));
          }
          if (component.type === 'variable-trigger') {
            const rule = component as IVariableTriggerComponent;
            const target = rule.variableId ? sharedVariables.get(rule.variableId) : undefined;
            if (field.path === 'variableId') return <label key={field.path}><span>{field.label}</span><select value={rule.variableId ?? ''} onChange={event => {
              const variableId = event.target.value;
              const next = sharedVariables.get(variableId);
              updateComponentById(entity.id, component.id, '选择监听变量', current => ({
                ...current, variableId: variableId || undefined, operator: 'equals',
                threshold: next ? defaultSharedVariableValue(next.valueType) : undefined,
              }));
            }}><option value="">请选择</option>
              {rule.variableId && !target && <option value={rule.variableId} disabled>{rule.variableId}（未声明）</option>}
              {[...sharedVariables].map(([id, row]) => <option key={id} value={id}>{row.label ? `${row.label} · ${id}` : id}</option>)}
            </select></label>;
            if (field.path === 'operator') return <label key={field.path}><span>{field.label}</span><select value={rule.operator} disabled={!target}
              onChange={event => setField(field, event.target.value)}>
              {field.options?.map(option => <option key={option.value} value={option.value}
                disabled={option.value !== 'equals' && target?.valueType !== 'integer'}>{option.label}</option>)}
            </select></label>;
            if (field.path === 'threshold') return target
              ? renderVariableValue(field, target.valueType, currentValue, value => setField(field, value)) : null;
          }
          if (component.type === 'event' || component.type === 'variable-trigger') {
            const action = (component as IEventComponent | IVariableTriggerComponent).action;
            const writeActorAction = (next: DungeonActorAction) => updateComponentById(entity.id, component.id,
              '修改角色动作', current => ({ ...current, action: next }));
            if (field.path === 'action.type') return <label key={field.path}><span>{field.label}</span>
              <select value={action?.type ?? ''} onChange={event => {
                const type = event.target.value;
                if (isDungeonActorActionType(type)) writeActorAction(createDungeonActorAction(type));
                else if (isDungeonActorActionType(action?.type)) updateComponentById(entity.id, component.id, '修改执行动作',
                  current => ({ ...current, action: { type } }));
                else setField(field, type);
              }}><option value="" disabled>选择动作</option>
                {field.options?.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select></label>;
            if (field.path.startsWith('action.') && (action?.type === 'actor-teleport' || action?.type === 'actor-move-step')) {
              return field.path === 'action.targetEntityId'
                ? <DungeonActorActionFields key={field.path} action={action} map={mapDocument ?? undefined} onChange={writeActorAction} />
                : null;
            }
            if (action?.type === 'service') {
              if (field.path === 'action.commandId') return <DungeonServiceIdField key={field.path} value={action.commandId ?? ''}
                onChange={value => updateComponentById(entity.id, component.id, '修改服务指令', current => {
                  const next = valueWithPath(current, field.path, value);
                  return valueWithPath(next, 'action.parameters', switchService(action.commandId, value, action.parameters));
                })} />;
              if (field.path === 'action.parameters' && isKnownDungeonService(action.commandId)) {
                return <DungeonKnownServiceParameters key={field.path} id={action.commandId} parameters={action.parameters}
                  map={mapDocument ?? undefined} onChange={value => setField(field, value)} />;
              }
            }
            if (action?.type === 'shared-variable') {
              const target = sharedVariables.get(action.variableId);
              const operation = action.variableOperation ?? 'set';
              if (field.path === 'action.variableId') return <label key={field.path}><span>{field.label}</span><select value={action.variableId ?? ''} onChange={event => {
                const variableId = event.target.value;
                const next = sharedVariables.get(variableId);
                updateComponentById(entity.id, component.id, '选择共享变量', current => ({
                  ...current, action: { type: 'shared-variable', variableId: variableId || undefined, variableOperation: 'set',
                    value: next ? defaultSharedVariableValue(next.valueType) : undefined },
                }));
              }}><option value="">请选择</option>
                {action.variableId && !target && <option value={action.variableId} disabled>{action.variableId}（未声明）</option>}
                {[...sharedVariables].map(([id, row]) => <option key={id} value={id}>{row.label ? `${row.label} · ${id}` : id}</option>)}
              </select></label>;
              if (field.path === 'action.variableOperation') return <label key={field.path}><span>{field.label}</span><select value={operation} disabled={!target} onChange={event => {
                if (!target) return;
                const variableOperation = event.target.value;
                updateComponentById(entity.id, component.id, '修改共享变量操作', current => ({
                  ...current, action: { ...action, variableOperation,
                    value: variableOperation === 'add' ? 1 : variableOperation === 'set' ? defaultSharedVariableValue(target.valueType) : undefined },
                }));
              }}>{field.options?.map(option => <option key={option.value} value={option.value}
                disabled={option.value === 'add' && target?.valueType !== 'integer' || option.value === 'toggle' && target?.valueType !== 'boolean'}>{option.label}</option>)}</select></label>;
              if (field.path === 'action.value') return target && (operation === 'set' || operation === 'add')
                ? renderVariableValue(field, target.valueType, currentValue, value => setField(field, value)) : null;
            }
          }
          if ((component.type === 'event' || component.type === 'variable-trigger') && ['action.targetEntityId', 'action.operation', 'action.stateId', 'action.groupId'].includes(field.path)) {
            const action = (component as IEventComponent).action;
            if (action?.type !== 'visual-state') return null;
            const operation = action.operation ?? 'set';
            const isRotation = operation !== 'set';
            if (field.path === 'action.stateId' && isRotation || field.path === 'action.groupId' && !isRotation) return null;
            const stateRows = (mapDocument?.components['visual-state'] ?? []).filter(row => row.enabled !== false);
            const settingsOf = (id: string) => stateRows.find(row => row.entityId === id) as unknown as IVisualStateComponent | undefined;
            const isTarget = field.path === 'action.targetEntityId';
            const isOperation = field.path === 'action.operation';
            const settings = settingsOf(action.targetEntityId);
            let choices: readonly { value: string; label: string }[];
            if (isTarget) choices = (mapDocument?.entities ?? [])
              .filter(item => item.entityType === 'visual-object' && item.enabled !== false && settingsOf(item.id)?.states?.length)
              .map(item => ({ value: item.id, label: `${item.name ?? item.id} · ${item.id}` }));
            else if (isOperation) choices = field.options ?? [];
            else if (isRotation) choices = (settings?.rotationGroups ?? []).map(item => ({ value: item.id, label: item.id }));
            else choices = (settings?.states ?? []).map(item => ({ value: item.id, label: item.label ? `${item.label} · ${item.id}` : item.id }));
            const current = String(isOperation ? operation : currentValue ?? '');
            return <label key={field.path}><span>{field.label}</span><select value={current} onChange={event => {
              const value = event.target.value || undefined;
              if (isTarget || isOperation) updateComponentById(entity.id, component.id, `修改 ${field.label}`, previous => {
                let next = valueWithPath(previous, field.path, value);
                if (isTarget || value !== 'set') next = valueWithPath(next, 'action.stateId', undefined);
                if (isTarget || value === 'set') next = valueWithPath(next, 'action.groupId', undefined);
                return next;
              });
              else setField(field, value);
            }}>{!isOperation && <option value="">请选择</option>}
              {current && !choices.some(choice => choice.value === current) && <option value={current} disabled>{current}（不可用）</option>}
              {choices.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
            </select></label>;
          }
          if ((component.type === 'event' || component.type === 'variable-trigger') && field.path === 'action.uiPresetKey') {
            return <DialogueUiPresetPicker key={field.path} component={component} label={field.label} onChange={value => setField(field, value)}
              map={mapDocument ?? undefined} ownerId={entity.id}
              variables={sharedVariables} onInputsChange={value => updateComponentById(entity.id, component.id,
                '修改对话入参', current => valueWithPath(current, 'action.inputs', Object.keys(value).length ? value : undefined))} />;
          }
          if (component.type === 'event' && ['worldSides', 'localSides'].includes(field.path)) {
            if (component.directionSpace !== (field.path === 'worldSides' ? 'world' : 'target-local')) return null;
            return <InteractionDirectionPicker key={field.path} field={field} value={currentValue} onChange={value => setField(field, value)} />;
          }
          if (field.control === 'textarea') return <label key={`${component.id}-${field.path}-${JSON.stringify(currentValue)}`}>
            <span>{field.label}</span>
            <textarea rows={8} defaultValue={String(currentValue ?? '')} placeholder={field.placeholder}
              onBlur={(event) => { if (event.currentTarget.value !== String(currentValue ?? '')) setField(field, event.currentTarget.value); }} />
          </label>;
          if (field.control === 'checkbox') return <label className="physics-check" key={field.path}><input type="checkbox" checked={currentValue === true} onChange={(event) => setField(field, event.target.checked)} /><span>{field.label}</span></label>;
          if (field.control === 'multi-select') {
            const selected = Array.isArray(currentValue) ? currentValue.filter((value): value is string => typeof value === 'string') : [];
            return <fieldset className="component-multi-select" key={field.path}><legend>{field.label}</legend>{field.options?.map((option) => <label className="physics-check" key={option.value}><input type="checkbox" checked={selected.includes(option.value)} onChange={(event) => setField(field, event.target.checked ? [...selected, option.value] : selected.filter((value) => value !== option.value))} /><span>{option.label}</span></label>)}</fieldset>;
          }
          if (field.control === 'select') return <label key={field.path}><span>{field.label}</span><select value={String(currentValue ?? '')} disabled={!field.options?.length} onChange={(event) => { const value = event.target.value; if (value === '' && field.optional) setField(field, undefined); else if (field.options?.some((option) => option.value === value)) setField(field, value); }}>{field.optional ? <option value="">不启用</option> : null}{!field.options?.length ? <option value="">没有可选固定值</option> : null}{field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>;
          if (field.control === 'tags') return <label key={`${field.path}-${JSON.stringify(currentValue)}`}><span>{field.label}</span><textarea rows={2} defaultValue={Array.isArray(currentValue) ? currentValue.join(', ') : ''} placeholder={field.placeholder} onInput={(event) => { event.currentTarget.dataset.dirty = 'true'; }} onBlur={(event) => { if (event.currentTarget.dataset.dirty !== 'true') return; setField(field, event.currentTarget.value.split(/[，,\n]/).map((tag) => tag.trim()).filter(Boolean)); delete event.currentTarget.dataset.dirty; }} /></label>;
          if ((component.type === 'spatial-collider' || component.type === 'actor-spawn') && (field.path === 'collisionLayer' || field.path === 'collisionMask')) {
            return <CollisionBitsField key={field.path} player={component.type === 'actor-spawn'} label={field.label} mask={field.path === 'collisionMask'} value={currentValue} onChange={value => setField(field, value)} />;
          }
          if (component.type === 'visual-objects' && field.path === 'objects') {
            return <VisualObjectsField entity={entity} key={component.id} label={field.label} value={currentValue} checkClass="physics-check" onChange={value => setField(field, value)} />;
          }
          if (field.control === 'json') return <label key={`${component.id}-${field.path}-${JSON.stringify(currentValue)}`}><span>{field.label}</span><textarea rows={4} defaultValue={currentValue === undefined ? '' : JSON.stringify(currentValue, null, 2)} placeholder={field.placeholder} onInput={(event) => { event.currentTarget.dataset.dirty = 'true'; }} onBlur={(event) => { if (event.currentTarget.dataset.dirty !== 'true') return; const text = event.currentTarget.value.trim(); try { event.currentTarget.setCustomValidity(''); setField(field, text ? JSON.parse(text) : undefined); delete event.currentTarget.dataset.dirty; } catch { event.currentTarget.setCustomValidity('请输入合法 JSON'); event.currentTarget.reportValidity(); } }} /></label>;
          if (field.control === 'number') return <label key={`${field.path}-${String(currentValue)}`}><span>{field.label}</span><input type="number" min={field.min} max={field.max} step={field.step ?? 1} defaultValue={typeof currentValue === 'number' ? currentValue : ''} onInput={(event) => { event.currentTarget.dataset.dirty = 'true'; }} onBlur={(event) => { if (event.currentTarget.dataset.dirty !== 'true') return; setField(field, event.currentTarget.value === '' ? undefined : Number(event.currentTarget.value)); delete event.currentTarget.dataset.dirty; }} /></label>;
          return <label key={`${field.path}-${String(currentValue)}`}><span>{field.label}</span><input defaultValue={String(currentValue ?? '')} placeholder={field.placeholder} onInput={(event) => { event.currentTarget.dataset.dirty = 'true'; }} onBlur={(event) => { if (event.currentTarget.dataset.dirty !== 'true') return; setField(field, event.currentTarget.value || undefined); delete event.currentTarget.dataset.dirty; }} /></label>;
        })}
      </div> : <label className="unknown-component-json"><span>未注册组件，使用原始 JSON 编辑</span><textarea key={`${component.id}-${JSON.stringify(component)}`} rows={8} defaultValue={JSON.stringify(component, null, 2)} onInput={(event) => { event.currentTarget.dataset.dirty = 'true'; }} onBlur={(event) => { if (event.currentTarget.dataset.dirty !== 'true') return; try { const parsed = JSON.parse(event.currentTarget.value) as IComponent; if (!parsed.id || !parsed.type || !parsed.version) throw new Error(); event.currentTarget.setCustomValidity(''); updateComponentById(entity.id, component.id, `修改未注册 Component：${component.type}`, () => parsed); delete event.currentTarget.dataset.dirty; } catch { event.currentTarget.setCustomValidity('必须包含合法的 id、type、version'); event.currentTarget.reportValidity(); } }} /></label>}
      <details className="inspector-advanced"><summary>高级设置与操作</summary><div className="inspector-advanced__body"><div className="component-instance-meta"><label><span>Component Slot</span><input key={`${component.id}-slot-${component.slot ?? ''}`} defaultValue={component.slot ?? ''} placeholder="多实例跨 Entity 匹配键" onInput={(event) => { event.currentTarget.dataset.dirty = 'true'; }} onBlur={(event) => { if (event.currentTarget.dataset.dirty !== 'true') return; updateComponentById(entity.id, component.id, '修改 Component Slot', (current) => ({ ...current, slot: event.currentTarget.value || undefined })); delete event.currentTarget.dataset.dirty; }} /></label></div><button type="button" className="danger-button compact-button" disabled={isRequired} onClick={() => removeComponentById(entity.id, component.id)}>{isRequired ? '必需组件，不能删除' : '删除 Component'}</button></div></details>
    </InspectorSection></div>;
  };

const renderBatchField = (field: ComponentFieldSchema) => {
    const fieldState = resolveBatchFieldValue(activeBatchComponents, field);
    const currentValue = fieldState.state === 'same' ? fieldState.value : undefined;
    const mixed = fieldState.state === 'mixed';
    const editable = field.batch?.editable === true;
    const status = mixed ? '多个值' : fieldState.state === 'missing' ? '未设置' : undefined;
    if (!editable) return <div className="batch-readonly-field" key={field.path}><span>{field.label}</span><strong>{status ?? JSON.stringify(currentValue)}</strong><em>只读 · 字段未声明批量兼容</em></div>;
    if (field.control === 'checkbox') return <label className="physics-check batch-field" key={field.path}><input type="checkbox" checked={currentValue === true} ref={(element) => { if (element) element.indeterminate = mixed; }} onChange={(event) => batchSetComponentField(field, event.target.checked)} /><span>{field.label}{status ? <em>{status}</em> : null}</span></label>;
    if (field.control === 'multi-select') {
      const selected = Array.isArray(currentValue) ? currentValue.filter((value): value is string => typeof value === 'string') : [];
      return <fieldset className="component-multi-select batch-field" key={field.path}><legend>{field.label}{status ? <em>{status}</em> : null}</legend>{field.options?.map((option) => <label className="physics-check" key={option.value}><input type="checkbox" checked={!mixed && selected.includes(option.value)} ref={(element) => { if (element) element.indeterminate = mixed; }} onChange={(event) => batchSetComponentField(field, event.target.checked ? [...selected, option.value] : selected.filter((value) => value !== option.value))} /><span>{option.label}</span></label>)}</fieldset>;
    }
    if (field.control === 'select') return <label className="batch-field" key={field.path}><span>{field.label}{status ? <em>{status}</em> : null}</span><select value={mixed ? '__mixed__' : String(currentValue ?? '')} disabled={!field.options?.length} onChange={(event) => { const value = event.target.value; if (value === '' && field.optional) batchSetComponentField(field, undefined); else if (field.options?.some((option) => option.value === value)) batchSetComponentField(field, value); }}>{mixed ? <option value="__mixed__" disabled>多个值（选择后覆盖全部）</option> : null}{field.optional ? <option value="">不启用</option> : null}{!field.options?.length ? <option value="">没有可选固定值</option> : null}{field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>;
    if (field.control === 'json') return <label className="batch-field" key={`${field.path}-${fieldState.state}-${JSON.stringify(currentValue)}`}><span>{field.label}{status ? <em>{status}</em> : null}</span><textarea rows={4} defaultValue={currentValue === undefined ? '' : JSON.stringify(currentValue, null, 2)} placeholder={mixed ? '多个值；输入后覆盖全部目标' : field.placeholder} onInput={(event) => { event.currentTarget.dataset.dirty = 'true'; }} onBlur={(event) => { if (event.currentTarget.dataset.dirty !== 'true') return; const text = event.currentTarget.value.trim(); try { event.currentTarget.setCustomValidity(''); batchSetComponentField(field, text ? JSON.parse(text) : undefined); delete event.currentTarget.dataset.dirty; } catch { event.currentTarget.setCustomValidity('请输入合法 JSON'); event.currentTarget.reportValidity(); } }} /></label>;
    if (field.control === 'tags') return <label className="batch-field" key={`${field.path}-${fieldState.state}-${JSON.stringify(currentValue)}`}><span>{field.label}{status ? <em>{status}</em> : null}</span><textarea rows={2} defaultValue={Array.isArray(currentValue) ? currentValue.join(', ') : ''} placeholder={mixed ? '多个值；输入后覆盖全部目标' : field.placeholder} onInput={(event) => { event.currentTarget.dataset.dirty = 'true'; }} onBlur={(event) => { if (event.currentTarget.dataset.dirty !== 'true') return; batchSetComponentField(field, event.currentTarget.value.split(/[，,\n]/).map((tag) => tag.trim()).filter(Boolean)); delete event.currentTarget.dataset.dirty; }} /></label>;
    if (field.control === 'number') return <label className="batch-field" key={`${field.path}-${fieldState.state}-${String(currentValue)}`}><span>{field.label}{status ? <em>{status}</em> : null}</span><input type="number" min={field.min} max={field.max} step={field.step ?? 1} defaultValue={typeof currentValue === 'number' ? currentValue : ''} placeholder={mixed ? '多个值' : field.placeholder} onInput={(event) => { event.currentTarget.dataset.dirty = 'true'; }} onBlur={(event) => { if (event.currentTarget.dataset.dirty !== 'true') return; batchSetComponentField(field, event.currentTarget.value === '' ? undefined : Number(event.currentTarget.value)); delete event.currentTarget.dataset.dirty; }} /></label>;
    return <label className="batch-field" key={`${field.path}-${fieldState.state}-${String(currentValue)}`}><span>{field.label}{status ? <em>{status}</em> : null}</span><input defaultValue={String(currentValue ?? '')} placeholder={mixed ? '多个值；输入后覆盖全部目标' : field.placeholder} onInput={(event) => { event.currentTarget.dataset.dirty = 'true'; }} onBlur={(event) => { if (event.currentTarget.dataset.dirty !== 'true') return; batchSetComponentField(field, event.currentTarget.value || undefined); delete event.currentTarget.dataset.dirty; }} /></label>;
  };

  const observation = useMapObservation(model, controls);
  const painting = useMapPainting(model, controls, observation);
  const outline = useMemo(() => mapDocument ? createMapOutline(mapDocument) : undefined, [mapDocument]);
  const browsers = useMemo(() => mapDocument ? createMapBrowserIndexes(mapDocument, outline) : undefined, [mapDocument, outline]);
  const outlineItems = useMemo(() => outline ? Object.fromEntries(Object.entries(outline.items).map(([id, item]) => [id, {
    ...item, typeLabel: item.typeLabel ? ENTITY_TYPE_REGISTRY.get(item.typeLabel)?.label ?? item.typeLabel : undefined,
  }])) : {}, [outline]);
  const selectedOutlineIds = outline ? [...outline.locations].filter(([, location]) => location.entityId
    ? location.entityId === selectedEntityId
    : !selectedEntityId && canvasSelections.some(selection => selection.mode === location.selection.mode
      && (selection.sharedEdgeId ? selection.sharedEdgeId === location.selection.sharedEdgeId
        : selection.sharedPointId ? selection.sharedPointId === location.selection.sharedPointId
        : selection.x === location.selection.x && selection.y === location.selection.y
          && selection.direction === location.selection.direction))).map(([id]) => id) : [];
  const outlinePanel = <ObjectHierarchy title="地图内容" eyebrow="MAP CONTENTS" items={outlineItems} rootIds={outline?.roots ?? []}
    selectedIds={selectedOutlineIds} defaultExpandedIds={outline?.roots} enableRangeSelection searchPlaceholder="搜索名称、类型、ID 或组件"
    emptyLabel="当前地图没有匹配的 Entity，可在地图空格添加" status={mapDocument ? mapDocument.entities.length + ' Entity' : undefined}
    onSelectionChange={(ids, mode) => {
      const location = ids[0] && outline?.locations.get(ids[0]);
      if (mode === 'replace') {
        if (!location) return;
        observation.locate();
        if (location.entityId) selectEntityAt(location.entityId, location.selection);
        else { setSelectedEntityId('');setSelectedComponentId('');handleCanvasSelectionsChange([location.selection]); }
        return;
      }
      const choices = ids.flatMap(id => { const item = outline?.locations.get(id);return item ? [item.selection] : []; });
      if (!choices.length) return;
      const next = new Map((mode === 'toggle' ? canvasSelections : []).map(selection => [selectionObjectId(selection), selection]));
      for (const selection of choices) {
        const key = selectionObjectId(selection);
        if (mode === 'toggle' && next.has(key)) next.delete(key);else next.set(key, selection);
      }
      setSelectedEntityId('');setSelectedComponentId('');handleCanvasSelectionsChange([...next.values()]);
    }}
    onClearSelection={() => { setSelectedEntityId('');setSelectedComponentId('');handleCanvasSelectionsChange([]); }}
    footer={<><span>{map.width} × {map.height} · 只列出有内容的空间</span><span>Ctrl / ⌘ 多选 · Shift 连选</span></>} />;
  const entityItems = useMemo(() => Object.fromEntries(Object.entries(browsers?.entities.items ?? {}).map(([id, item]) => [id, {
    ...item, typeLabel: item.typeLabel ? ENTITY_TYPE_REGISTRY.get(item.typeLabel)?.label ?? item.typeLabel : undefined,
    searchText: `${item.searchText ?? ''} ${(item.searchText ?? '').split(' ').map(type => COMPONENT_REGISTRY.get(type)?.label ?? '').join(' ')}`,
    title: `${item.title}\n${(browsers?.entityLocations.get(browsers.entityRows.get(id) ?? '') ?? []).map(selectionObjectLabel).join('\n')}`,
  }])), [browsers]);
  const componentItems = useMemo(() => Object.fromEntries(Object.entries(browsers?.components.items ?? {}).map(([id, item]) => {
    const type = browsers?.componentTypes.get(id), rowType = type ?? browsers?.componentRows.get(id)?.type;
    const label = rowType ? COMPONENT_REGISTRY.get(rowType)?.label ?? (rowType === 'spatial-attachment' ? '空间挂载（定位）' : rowType) : '';
    return [id, { ...item, label: type ? label : item.label, searchText: `${item.searchText ?? ''} ${label}` }];
  })), [browsers]);
  const chooseBrowserEntity = (entityId: string, componentId?: string) => {
    const locations = browsers?.entityLocations.get(entityId);if (!locations?.length) return;
    if (objectPanel.current) objectPanel.current.open = true;
    const current = locations.find(location => canvasSelection && selectionObjectId(location) === selectionObjectId(canvasSelection));
    setQuery('');
    observation.locate();
    if (componentId) observation.openInspector();
    selectEntityAt(entityId, current ?? locations[0]);
    if (componentId) {
      model.setSelectedComponentId(componentId);
      requestAnimationFrame(() => focusComponent(componentId));
    }
  };
  const locationSummary = (entityId: string) => {
    const locations = browsers?.entityLocations.get(entityId) ?? [];
    return locations.length ? `${selectionObjectLabel(locations[0])}${locations.length > 1 ? ` · 共 ${locations.length} 处` : ''}` : '无有效挂载';
  };
  const entitiesPanel = <ObjectHierarchy title="实体" eyebrow="ENTITIES" items={entityItems} rootIds={browsers?.entities.roots ?? []}
    selectedIds={selectedEntityId ? [`entity:${selectedEntityId}`] : []} searchPlaceholder="搜索实体名称、类型、ID 或组件"
    onSelectionChange={ids => { const entityId = ids[0] && browsers?.entityRows.get(ids[0]);if (entityId) chooseBrowserEntity(entityId); }}
    renderRowMetadata={id => { const entityId = browsers?.entityRows.get(id);return entityId ? <span className="map-browser-metadata"><span>{locationSummary(entityId)}</span><span>{browsers?.componentCounts.get(entityId) ?? 0} 组件</span></span> : null; }}
    footer={<span>{browsers?.entities.roots.length ?? 0} 个实体 · 多处挂载只显示一次</span>} />;
  const mounts = selectedEntity ? browsers?.entityLocations.get(selectedEntity.id) ?? [] : [];
  const selectedComponentRows = [...(browsers?.componentRows ?? [])].filter(([, row]) => row.entityId === selectedEntityId && row.componentId === selectedComponentId).map(([id]) => id);
  const componentsPanel = <ObjectHierarchy title="组件" eyebrow="COMPONENTS" items={componentItems} rootIds={browsers?.components.roots ?? []}
    selectedIds={selectedComponentRows} defaultExpandedIds={browsers?.components.roots} searchPlaceholder="搜索组件类型、ID、实体或 Slot"
    onSelectionChange={ids => { const row = ids[0] && browsers?.componentRows.get(ids[0]);if (row) chooseBrowserEntity(row.entityId, row.type === 'spatial-attachment' ? undefined : row.componentId); }}
    renderRowMetadata={id => { const row = browsers?.componentRows.get(id);return row ? <span className="map-browser-metadata"><span>{locationSummary(row.entityId)}</span><span>{row.componentId}</span></span> : null; }}
    footer={<span>{browsers?.componentRows.size ?? 0} 个组件 · 空间挂载项定位所属实体</span>} />;
  return <DungeonMapWorkbench inspectRequest={observation.inspect}
    documentBar={<>
      <div className="editor-command-bar__document">
              <strong>{activePreset?.name ?? '未命名地图'}</strong>
              <span>{activePresetKey || map.id}</span>
              {hasUnsavedCurrentPreset ? <i title="存在未保存修改">● 未保存</i> : <i className="is-saved">✓ 已保存</i>}
            </div>
      <select className="map-workbench-preset" aria-label="当前地图预设" value={activePresetKey} onChange={event => selectMapPreset(event.target.value)}>
        {Object.values(mapPresets).map(preset => <option key={preset.presetKey} value={preset.presetKey}>{preset.name} · {preset.presetKey}</option>)}
      </select>
      <div className="editor-command-bar__actions">
              <button type="button" title="撤销最近一次数据修改" disabled={!mapStore?.canUndo || Boolean(pendingMutationPlan)} onClick={undoMutationPlan}>↶</button>
              <button type="button" title="重做最近一次数据修改" disabled={!mapStore?.canRedo || Boolean(pendingMutationPlan)} onClick={redoMutationPlan}>↷</button>
              <span className={`validation-command${validationIssues.length ? ' has-errors' : ''}`} title={validationIssues[0]?.message ?? '地图校验通过'}>{validationIssues.length ? `${validationIssues.length} 项问题` : '✓ 校验通过'}</span>
              <button type="button" className="save-command" disabled={presetSaving} onClick={() => void saveMapPresets()}>{presetSaving ? '保存中…' : '保存'}</button>
            </div>
    </>}
    toolbar={<div className="editor-command-bar__selection">
              <div className="selection-mode-toolbar" role="group" aria-label="视角">
                {(['2d', '3d'] as const).map(value => <button key={value} type="button" className={dimension === value ? 'is-active' : ''} aria-pressed={dimension === value} onClick={() => { if (value !== dimension) { observation.closeIsolation(); setDimension(value); } }}>{value.toUpperCase()}</button>)}
              </div>
              <div className="selection-mode-toolbar" role="group" aria-label="显示内容">
                {(['logic', 'game'] as const).map(value => <button key={value} type="button" className={contentMode === value ? 'is-active' : ''} aria-pressed={contentMode === value} onClick={() => { if (value !== contentMode) { observation.closeIsolation(); setContentMode(value); } }}>{value === 'logic' ? '逻辑' : '完整场景'}</button>)}
              </div>
              <span>选择</span>
              <div className="selection-mode-toolbar" role="group" aria-label="Canvas 选择类型">
                {([['all', '自动'], ['map', '地图'], ['tile', '格子'], ['edge', '单格边'], ['shared', '公用边'], ['point', '公用点']] as const).map(([mode, label]) => <button type="button" key={mode} className={selectionMode === mode ? 'is-active' : ''} aria-pressed={selectionMode === mode} disabled={!!observation.isolated || painting.capturing} onClick={() => changeSelectionMode(mode)}>{label}</button>)}
              </div>
              {observation.toolbar}
              {painting.toggle}
            </div>}
    outline={outlinePanel}
    entities={entitiesPanel} components={componentsPanel}
    inspectorTitle={canvasSelections.length > 1 ? "批量编辑" : selectedEntity?.name ?? (canvasSelection ? selectionObjectLabel(canvasSelection) : '未选择对象')}
    inspectorStatus={canvasSelections.length > 1 ? canvasSelections.length + ' 个空间' : selectedEntity?.entityType}
    inspector={<><details className="map-inspector-group" id="map-inspector-object" ref={objectPanel} open>
        <summary>对象属性</summary>
        {canvasSelection && canvasSelections.length === 1 && <nav className="map-crumbs" aria-label="对象路径">
          <button title="适应全图" onClick={() => { observation.closeIsolation(); controls.navigate('fit'); }}>地图</button>
          <span>›</span><button title="聚焦所属空间" onClick={() => { setQuery('');controls.navigate('focus');
            objectPanel.current?.querySelector('.entity-outline')?.scrollIntoView({block:'nearest'});
          }}>{selectionObjectLabel(canvasSelection)}</button>
          {selectedEntity && <><span>›</span><button onClick={() => observation.openInspector('.entity-primary-fields input')}>
            {selectedEntity.name || ENTITY_TYPE_REGISTRY.get(selectedEntity.entityType)?.label || selectedEntity.entityType}
          </button></>}
          <button onClick={() => { if (collapsedPanelIds.has('selection')) toggleCollapsedId(setCollapsedPanelIds,'selection');
            requestAnimationFrame(()=>document.getElementById('lab-inspector-section')?.scrollIntoView({block:'start'}));
          }}>原始数据</button>
        </nav>}
        {observation.lockedSelection && <div className="map-lock-notice">选区包含锁定的图层
          <button onClick={observation.unlock}>解锁选区图层</button>
        </div>}
      <section inert={observation.lockedSelection} className="control-card entity-component-editor panel-section--inspector">
          <div className="map-editor__header"><button type="button" className="panel-collapse-button" aria-expanded={!collapsedPanelIds.has('entity-component')} onClick={() => toggleCollapsedId(setCollapsedPanelIds, 'entity-component')}><span className="panel-collapse-button__icon">{collapsedPanelIds.has('entity-component') ? '▸' : '▾'}</span><span className="panel-collapse-button__text"><strong>{canvasSelections.length > 1 ? '批量操作' : '空间内容'}</strong></span></button><strong>{canvasSelections.length > 1 ? `${canvasSelections.length} 个目标` : `${selectedContainerData?.entities.length ?? 0} Entity`}</strong></div>
          {!collapsedPanelIds.has('entity-component') ? <div className="collapsible-panel-body">
          {canvasSelections.length > 1 ? <div className="batch-editor">
            <div className="batch-edit-placeholder"><strong>批量编辑模式</strong><span>真实目标：{batchContainerTargets.length} 个数据容器</span><p>循环地图的重复视觉位置已按真实容器 ID 去重，所有写入均要求全部目标兼容。</p></div>
            {pendingMutationPlan ? <section className="batch-plan-preview"><div className="batch-section__title"><strong>待确认：{pendingMutationPlan.plan.label}</strong><span>{pendingMutationPlan.plan.summary.changedContainers} 个真实容器</span></div><div className="batch-plan-summary"><span>Entity ＋{pendingMutationPlan.plan.summary.createdEntities} / −{pendingMutationPlan.plan.summary.deletedEntities}</span><span>Component ＋{pendingMutationPlan.plan.summary.createdComponents} / −{pendingMutationPlan.plan.summary.deletedComponents}</span><span>阻止 {pendingMutationPlan.plan.blockedReasons.length}</span></div>{pendingMutationPlan.plan.blockedReasons.length > 0 ? <div className="batch-plan-errors">{pendingMutationPlan.plan.blockedReasons.map((reason) => <div key={reason}>{reason}</div>)}</div> : null}<div className="batch-plan-targets">{pendingMutationPlan.plan.changes.slice(0, 8).map((change) => <code key={change.targetId}>{change.targetId}</code>)}{pendingMutationPlan.plan.changes.length > 8 ? <span>另有 {pendingMutationPlan.plan.changes.length - 8} 个目标</span> : null}</div><div className="batch-plan-actions"><button type="button" onClick={cancelMutationPlan}>取消</button><button type="button" className="create-preset-button" disabled={pendingMutationPlan.plan.blockedReasons.length > 0 || pendingMutationPlan.plan.changes.length === 0} onClick={confirmMutationPlan}>确认并一次提交</button></div></section> : null}
            <section className="batch-section">
              <div className="batch-section__title"><strong>批量创建 Entity</strong><span>{batchEntityDefinitions.length} 种可用</span></div>
              {batchEntityDefinitions.length > 0 ? <><div className="batch-action-row"><select aria-label="批量创建 Entity 类型" value={effectiveBatchEntityTypeToCreate} onChange={(event) => setBatchEntityTypeToCreate(event.target.value)}>{batchEntityDefinitions.map((definition) => <option key={definition.type} value={definition.type}>{definition.label}</option>)}</select><button type="button" className="compact-button" disabled={Boolean(pendingMutationPlan)} onClick={batchCreateEntity}>生成创建计划</button></div><label className="batch-identity-field"><span>Archetype ID（跨容器匹配，可选）</span><input value={batchEntityArchetypeDraft} placeholder="例如 door:iron" onChange={(event) => setBatchEntityArchetypeDraft(event.target.value)} /></label></> : <div className="editor-empty">当前容器组合没有共同允许批量创建的 Entity 类型</div>}
            </section>
            <section className="batch-section">
              <div className="batch-section__title"><strong>目标 Entity</strong><span>按类型跨容器匹配</span></div>
              {compatibleBatchEntityGroups.length > 0 ? <select value={effectiveBatchEntityGroupType} onChange={(event) => { setBatchEntityGroupType(event.target.value); setBatchComponentTypeToCreate(''); setBatchComponentTypeToEdit(''); }}>{compatibleBatchEntityGroups.map((group) => <option key={group.key} value={group.key}>{ENTITY_TYPE_REGISTRY.get(group.entityType)?.label ?? group.entityType}{group.archetypeId ? ` · ${group.archetypeId}` : ' · 无 Archetype'} · {group.targets.length} 个</option>)}</select> : <div className="editor-empty">没有能在每个容器中唯一匹配的 Entity</div>}
              {batchEntityGroups.filter((group) => !group.compatible).length > 0 ? <div className="batch-readonly-list"><strong>只读 / 不兼容 Entity</strong>{batchEntityGroups.filter((group) => !group.compatible).map((group) => <div key={group.key}><span>{ENTITY_TYPE_REGISTRY.get(group.entityType)?.label ?? group.entityType}{group.archetypeId ? ` · ${group.archetypeId}` : ''}</span><em>{group.reason}</em></div>)}</div> : null}
            </section>
            {activeBatchEntityGroup ? <>
              <section className="batch-section">
                <div className="batch-section__title"><strong>批量添加 Component</strong><span>{batchComponentCreateDefinitions.length} 种可用</span></div>
                {batchComponentCreateDefinitions.length > 0 ? <><div className="batch-action-row"><select aria-label="批量添加 Component 类型" value={effectiveBatchComponentTypeToCreate} onChange={(event) => setBatchComponentTypeToCreate(event.target.value)}>{batchComponentCreateDefinitions.map((definition) => <option key={definition.type} value={definition.type}>{definition.label}</option>)}</select><button type="button" className="compact-button" disabled={Boolean(pendingMutationPlan)} onClick={batchAddComponent}>生成添加计划</button></div><label className="batch-identity-field"><span>Component Slot（多实例匹配，可选）</span><input value={batchComponentSlotDraft} placeholder="例如 on-enter" onChange={(event) => setBatchComponentSlotDraft(event.target.value)} /></label></> : <div className="editor-empty">没有可安全添加到全部目标 Entity 的 Component</div>}
              </section>
              <section className="batch-section">
                <div className="batch-section__title"><strong>批量编辑 Component</strong><span>仅单实例与明确开放字段</span></div>
                {editableBatchComponentGroups.length > 0 ? <><select value={effectiveBatchComponentTypeToEdit} onChange={(event) => setBatchComponentTypeToEdit(event.target.value)}>{editableBatchComponentGroups.map((group) => <option key={group.key} value={group.key}>{COMPONENT_REGISTRY.get(group.componentType)?.label ?? group.componentType}{group.slot ? ` · Slot: ${group.slot}` : ' · 默认槽位'}</option>)}</select>{activeBatchComponentDefinition ? <div className="physics-fields batch-fields">{activeBatchComponentDefinition.fields.map(renderBatchField)}</div> : null}</> : <div className="editor-empty">共同 Component 不支持批量字段编辑，数据仍保留为只读</div>}
                {batchComponentGroups.filter((group) => !group.compatible).length > 0 ? <div className="batch-readonly-list"><strong>只读 / 不兼容 Component 槽位</strong>{batchComponentGroups.filter((group) => !group.compatible).map((group) => <div key={group.key}><span>{COMPONENT_REGISTRY.get(group.componentType)?.label ?? group.componentType}{group.slot ? ` · ${group.slot}` : ' · 无 Slot'}</span><em>{group.reason}</em></div>)}</div> : null}
              </section>
              <section className="batch-section">
                <div className="batch-section__title"><strong>共同存在的 Component</strong><span>按类型匹配，不使用实例 ID</span></div>
                <div className="batch-component-status-list">{[...new Set(batchEntityTargets.flatMap((target) => target.entity.components.map((component) => component.type)))].map((componentType) => {
                  const definition = COMPONENT_REGISTRY.get(componentType);
                  const canDelete = batchComponentDeleteDefinitions.some((item) => item.type === componentType);
                  const canEdit = batchComponentEditDefinitions.some((item) => item.type === componentType);
                  const existsEverywhere = batchEntityTargets.every((target) => target.entity.components.some((component) => component.type === componentType));
                  return <div key={componentType}><span><strong>{definition?.label ?? componentType}</strong><small>{existsEverywhere ? canEdit ? '可批量编辑' : '只读显示' : '并非所有目标都存在'}</small></span>{canDelete ? <button type="button" className="danger-button icon-button" onClick={() => batchDeleteComponent(componentType)}>删除全部同类型实例</button> : <em>{existsEverywhere ? '禁止批量删除' : '不参与批量操作'}</em>}</div>;
                })}</div>
              </section>
            </> : null}
          </div> : !selectionHasTarget ? <div className="editor-empty">当前位置没有可编辑的数据容器</div> : <div className="single-selection-inspector">
            <section className="entity-outline">
              <div className="entity-outline__header"><strong>空间实体</strong><span>{selectedContainerData?.entities.length ?? 0}</span></div>
              <div className="entity-outline__list">{(selectedContainerData?.entities ?? []).map((entity) => {
                const definition = ENTITY_TYPE_REGISTRY.get(entity.entityType);
                const active = selectedEntity?.id === entity.id;
                return <button type="button" key={entity.id} className={`entity-outline__item${active ? ' is-active' : ''}`} onClick={() => selectEntity(entity.id)}><i style={{ background: definition?.labAppearance.color ?? '#94a3b8' }} /><span><strong>{entity.name || '未命名 Entity'}</strong><small>{definition?.label ?? entity.entityType} · {entity.components.length} Components</small></span><b>›</b></button>;
              })}{selectedContainerData?.entities.length === 0 ? <div className="editor-empty">当前容器中暂无 Entity</div> : null}</div>
              <div className="entity-add-row"><label className="component-toolbar__field"><span>新增 Entity 类型</span><select aria-label="新增 Entity 类型" value={effectiveEntityTypeToAdd} disabled={availableEntityDefinitions.length === 0} onChange={(event) => setEntityTypeToAdd(event.target.value)}>{availableEntityDefinitions.length === 0 ? <option value="">当前容器无可用类型</option> : null}{availableEntityDefinitions.map((definition) => <option key={definition.type} value={definition.type}>{definition.label}</option>)}</select></label><button type="button" className="compact-button" disabled={!effectiveEntityTypeToAdd} onClick={addEntityToSelection}>＋ Entity</button></div>
            </section>
            {selectedEntity ? [selectedEntity].map((entity) => {
              const entityDefinition = ENTITY_TYPE_REGISTRY.get(entity.entityType);
              const availableComponentDefinitions = COMPONENT_REGISTRY.listForEntity(entity.entityType)
                .filter(definition => definition.allowMultiple !== false || !entity.components.some(component => component.type === definition.type));
              const effectiveComponentTypeToAdd = availableComponentDefinitions.some((definition) => definition.type === componentTypeToAdd) ? componentTypeToAdd : availableComponentDefinitions[0]?.type ?? '';
              const chosen = entity.components.find((component) => component.id === selectedComponentId) ?? entity.components[0];
              return <section className="entity-inspector" key={entity.id}>
                <div className="entity-inspector__header"><span className="inspector-heading"><strong>{entity.name || '未命名 Entity'}</strong><small>{entityDefinition?.label ?? entity.entityType}</small></span><label className="component-enabled"><input type="checkbox" checked={entity.enabled !== false} onChange={(event) => updateEntityById(entity.id, '切换 Entity 启用状态', (current) => ({ ...current, enabled: event.target.checked }))} />启用</label><details className="inspector-more"><summary aria-label="Entity 更多操作">⋯</summary><div><button type="button" className="danger-button" onClick={() => removeEntityById(entity.id)}>删除 Entity</button></div></details></div>
                <div className="physics-fields entity-primary-fields"><label><span>名称</span><input key={`${entity.id}-name-${entity.name ?? ''}`} defaultValue={entity.name ?? ''} onInput={(event) => { event.currentTarget.dataset.dirty = 'true'; }} onBlur={(event) => { if (event.currentTarget.dataset.dirty !== 'true') return; updateEntityById(entity.id, '修改 Entity 名称', (current) => ({ ...current, name: event.currentTarget.value || undefined })); delete event.currentTarget.dataset.dirty; }} /></label></div>
                <details className="inspector-advanced"><summary>Entity 高级设置</summary><div className="inspector-advanced__body physics-fields"><label><span>Entity ID</span><input value={entity.id} readOnly /></label><label><span>Entity 类型</span><input value={entityDefinition ? `${entityDefinition.label} (${entity.entityType})` : `未注册 (${entity.entityType})`} readOnly /></label><label><span>原型 ID</span><input key={`${entity.id}-archetype-${entity.archetypeId ?? ''}`} defaultValue={entity.archetypeId ?? ''} onInput={(event) => { event.currentTarget.dataset.dirty = 'true'; }} onBlur={(event) => { if (event.currentTarget.dataset.dirty !== 'true') return; updateEntityById(entity.id, '修改 Entity Archetype ID', (current) => ({ ...current, archetypeId: event.currentTarget.value || undefined })); delete event.currentTarget.dataset.dirty; }} /></label></div></details>
                {mounts.length > 1 && <label className="mount-chooser">共 {mounts.length} 处挂载 · 共享属性
                  <select aria-label="定位其他挂载位置" value={selectionObjectId(canvasSelection!)} onChange={event => {
                    const target = mounts.find(slot => selectionObjectId(slot) === event.target.value);
                    if (target) { observation.locate();selectEntityAt(entity.id, target); }
                  }}>{mounts.map(location => <option key={selectionObjectId(location)} value={selectionObjectId(location)}>{selectionObjectLabel(location)}</option>)}</select>
                </label>}
                <div className="component-outline">
                  <div className="entity-outline__header"><strong>实体组件</strong><span>{entity.components.length}</span></div>
                  <input className="map-component-filter" type="search" placeholder="筛选组件、字段或 Slot" aria-label="筛选当前实体组件"
                    value={query} onChange={event => setQuery(event.target.value)} />
                  {query && !entity.components.some(matches) && <small>没有匹配的组件</small>}
                  <div className="component-outline__list">{entity.components.filter(matches).map((component) => {
                    const definition = COMPONENT_REGISTRY.get(component.type);
                    const required = entityDefinition?.requiredComponents?.includes(component.type) === true;
                    return <button type="button" key={component.id} className={`component-outline__item${chosen?.id === component.id ? ' is-active' : ''}`} onClick={() => focusComponent(component.id)}><i className={component.enabled === false ? 'is-disabled' : ''} /><span><strong>{definition?.label ?? component.type}</strong><small>{component.slot ? `Slot: ${component.slot}` : component.type}</small></span>{required ? <em>必需</em> : null}</button>;
                  })}{entity.components.length === 0 ? <div className="editor-empty">暂无 Component</div> : null}</div>
                  <div className="component-add-row"><label className="component-toolbar__field"><span>新增 Component</span><select aria-label={`新增 ${entity.name || entity.id} 的 Component 类型`} value={effectiveComponentTypeToAdd} disabled={availableComponentDefinitions.length === 0} onChange={(event) => setComponentTypeToAdd(event.target.value)}>{availableComponentDefinitions.length === 0 ? <option value="">当前 Entity 无可用组件</option> : null}{availableComponentDefinitions.map((definition) => <option key={definition.type} value={definition.type}>{definition.label}</option>)}</select></label><button type="button" className="compact-button" disabled={!effectiveComponentTypeToAdd} onClick={() => addComponentToEntity(entity.id, effectiveComponentTypeToAdd)}>＋ Component</button></div>
                </div>
                {entity.components.length > 0 && <div className="map-component-stack">
                  {entity.components.map(component => renderComponentCard(entity, component))}
                </div>}
              </section>;
            }) : null}
          </div>}
          </div> : null}
        </section>
<section inert={observation.lockedSelection} id="lab-inspector-section" className="control-card selection-panel panel-section panel-section--inspector">
          <div className="map-editor__header"><button type="button" className="panel-collapse-button" aria-expanded={!collapsedPanelIds.has('selection')} onClick={() => toggleCollapsedId(setCollapsedPanelIds, 'selection')}><span className="panel-collapse-button__icon">{collapsedPanelIds.has('selection') ? '▸' : '▾'}</span><span className="panel-collapse-button__text"><strong>选中数据</strong><small>左键选择 · 右键点击或框选取消</small></span></button><strong>{canvasSelections.length === 0 ? '未选择' : canvasSelections.length > 1 ? `${canvasSelections.length} 项` : `${canvasSelection!.x}, ${canvasSelection!.y}`}</strong></div>
          {!collapsedPanelIds.has('selection') ? <div className="collapsible-panel-body">
          {canvasSelections.length === 0 ? <div className="editor-empty">当前没有选中任何数据容器，可在地图上点击或框选。</div> : canvasSelections.length > 1 ? <>
            <div className="selection-overview"><strong>已选择 {uniqueBatchSelections.length} 个数据容器</strong><span>{selectionCountSummary}</span></div>
            <div className="selection-object-list">
              <div className="selection-object-list__header"><strong>选中对象列表</strong><span>已按真实容器 ID 去重</span></div>
              {uniqueBatchSelections.slice(0, SELECTION_LIST_PREVIEW_LIMIT).map(({ selection: item, target }) => <div className="selection-object-list__item" key={target.id}><span className="selection-object-list__marker">●</span><span className="selection-object-list__text"><strong>{selectionObjectLabel(item)}</strong><small>{selectionObjectId(item)}</small></span><button type="button" className="selection-object-list__remove" title={`取消选择 ${selectionObjectLabel(item)}`} aria-label={`取消选择 ${selectionObjectLabel(item)}`} onClick={() => removeSelectedContainer(target.id)}>−</button></div>)}
              {uniqueBatchSelections.length > SELECTION_LIST_PREVIEW_LIMIT ? <div className="selection-object-list__overflow">仅预览前 {SELECTION_LIST_PREVIEW_LIMIT} 项，另有 {uniqueBatchSelections.length - SELECTION_LIST_PREVIEW_LIMIT} 项仍参与批量操作与导出。</div> : null}
            </div>
            <div className="selection-multi-hint">下方 JSON 包含全部选中数据容器；循环拓扑的重复画布位置只导出一次。</div>
          </> : <div className="selection-summary"><span>类型：{SELECTION_MODE_LABEL[canvasSelection!.mode]}</span>{canvasSelection!.direction&&canvasSelection!.mode!=='point'?<span>方向：{DIRECTION_LABEL[canvasSelection!.direction]}</span>:null}</div>}
          <div className="selection-data-panel">
            <button type="button" className="selection-data-panel__header" aria-expanded={!selectionJsonCollapsed} onClick={toggleSelectionJson}>
              <span>{selectionJsonCollapsed ? '▸' : '▾'}</span>
              <strong>全部选中容器 JSON</strong>
              <small>{uniqueBatchSelections.length} 个容器{currentLoadedLargeSelectionJson ? ' · 已加载' : largeSelectionJsonRequiresConfirmation ? ' · 展开需确认' : ''}</small>
            </button>
            {!selectionJsonCollapsed ? <>
              <div className="selection-json-actions"><div><button type="button" onClick={copySelectedContainersJson}>复制 JSON</button><button type="button" onClick={downloadSelectedContainersJson}>下载 JSON</button></div><span>{selectionJsonMessage}</span></div>
              <pre className="selection-data">{selectedContainersJsonText}</pre>
            </> : null}
          </div>
          </div> : null}
        </section>

      </details>
      <details className="map-inspector-group map-inspector-settings" id="map-inspector-project">
        <summary>地图设置</summary>
        <section id="lab-project-section" className="control-card panel-section panel-section--project">
          <div className="status-row"><span>地图结构</span><strong>{validationIssues.length === 0 ? '校验通过' : `${validationIssues.length} 项错误`}</strong></div>
          <div className="status-row"><span>公用边</span><strong>{map.sharedEdges?.length ?? 0} 条</strong></div>
          <div className="status-row"><span>公用点</span><strong>{map.sharedPoints?.length ?? 0} 个</strong></div>
          <div className="status-row"><span>当前坐标</span><strong>{canvasSelection ? `${canvasSelection.x}, ${canvasSelection.y}` : '未选择'}</strong></div>
        </section>
<section className="control-card controls map-preset-controls panel-section--project">
          <div className="map-editor__header"><button type="button" className="panel-collapse-button" aria-expanded={!collapsedPanelIds.has('map-presets')} onClick={() => toggleCollapsedId(setCollapsedPanelIds, 'map-presets')}><span className="panel-collapse-button__icon">{collapsedPanelIds.has('map-presets') ? '▸' : '▾'}</span><span className="panel-collapse-button__text"><strong>地图预设</strong><small>拓扑参数只在新建时生效</small></span></button><strong>{Object.keys(mapPresets).length} 个</strong></div>
          {!collapsedPanelIds.has('map-presets') ? <div className="collapsible-panel-body">
          <label>当前预设<select value={activePresetKey} disabled={Object.keys(mapPresets).length === 0} onChange={(event) => selectMapPreset(event.target.value)}>{Object.keys(mapPresets).length === 0 ? <option value="">暂无已保存预设</option> : null}{Object.values(mapPresets).map((preset) => <option key={preset.presetKey} value={preset.presetKey}>{preset.name} · {preset.presetKey}</option>)}</select></label>
          {activePresetKey && mapPresets[activePresetKey] ? <><label>presetKey（按确认才生效）<span className="preset-key-row"><input value={presetKeyDraft} placeholder="输入新的 presetKey" onChange={(event) => setPresetKeyDraft(event.target.value)} /><button type="button" disabled={presetKeyDraft.trim() === activePresetKey} onClick={confirmPresetKeyChange}>确认修改 ID</button></span></label><label>当前预设名称<input value={mapPresets[activePresetKey].name} onChange={(event) => renameCurrentPreset(event.target.value)} /></label><div className="preset-actions"><button type="button" onClick={duplicateMapPreset}>复制当前预设</button><button type="button" className="danger-button" onClick={deleteMapPreset}>删除当前预设</button></div></> : null}
          <div className="preset-divider"><span>新地图参数</span><small>当前地图：{mapWidth} × {mapHeight}</small></div>
          <div className="map-size-fields">
            <label>地图 X<input type="number" min="1" step="1" required value={draftMapWidth} onChange={(event) => setDraftMapWidth(event.target.value === '' ? '' : event.target.valueAsNumber)} /></label>
            <label>地图 Y<input type="number" min="1" step="1" required value={draftMapHeight} onChange={(event) => setDraftMapHeight(event.target.value === '' ? '' : event.target.valueAsNumber)} /></label>
          </div>
          <label>拓扑模式<select value={draftTopologyMode} onChange={(event) => setDraftTopologyMode(event.target.value as DungeonMapTopologyMode)}><option value="bounded">有界模式</option><option value="loop-horizontal">左右循环</option><option value="loop-vertical">上下循环</option><option value="loop">双向循环</option></select></label>
          <div className="map-size-fields">
            <label>新预设 Key<input value={newPresetKey} onChange={(event) => setNewPresetKey(event.target.value)} /></label>
            <label>显示名称<input value={newPresetName} onChange={(event) => setNewPresetName(event.target.value)} /></label>
          </div>
          <button type="button" className="create-preset-button" onClick={createMapPreset}>新建地图预设</button>
          <div className="preset-save-actions">
            <button type="button" className="reload-preset-button" disabled={!activePresetKey || presetReloading} onClick={() => void reloadCurrentPreset()}>{presetReloading ? '正在重新加载…' : '重新加载当前预设'}</button>
            <button type="button" className="save-preset-button" disabled={presetSaving} onClick={() => void saveMapPresets()}>{presetSaving ? '正在保存…' : '保存全部地图预设'}</button>
          </div>
          <button type="button" disabled={!mapDocument || topologyShellCleanupPreview.entityCount === 0} onClick={cleanupGeneratedTopologyShells}>清理自动生成的拓扑占位 Entity</button>
          <small>{topologyShellCleanupPreview.entityCount > 0 ? `当前可安全清理 ${topologyShellCleanupPreview.entityCount} 个 Entity / ${topologyShellCleanupPreview.componentCount} 个 Component；操作可撤销。` : '当前地图没有检测到自动生成的拓扑占位 Entity。'}</small>
          {activePreset ? <div className={`preset-dirty-state${hasUnsavedCurrentPreset ? ' is-dirty' : ''}`}>{hasUnsavedCurrentPreset ? '当前预设存在尚未保存到 config 的修改' : '当前预设与最近加载 / 保存的版本一致'}</div> : null}
          <div className={`preset-status${presetError ? ' is-error' : ''}`}>{presetMessage}</div>
          </div> : null}
        </section>
<section className="control-card controls map-structure-controls panel-section--project">
          <div className="map-editor__header"><button type="button" className="panel-collapse-button" aria-expanded={!collapsedPanelIds.has('map-structure')} onClick={() => toggleCollapsedId(setCollapsedPanelIds, 'map-structure')}><span className="panel-collapse-button__icon">{collapsedPanelIds.has('map-structure') ? '▸' : '▾'}</span><span className="panel-collapse-button__text"><strong>地图结构</strong><small>整行 / 整列修改仅保存在当前页面</small></span></button><strong>{map.width} × {map.height}</strong></div>
          {!collapsedPanelIds.has('map-structure') ? <div className="collapsible-panel-body">
            <div className="map-structure-target">
              <span>操作基准</span>
              <strong>第 {targetRow + 1} 行 · 第 {targetColumn + 1} 列</strong>
              <small>{structureSelection ? '跟随 Canvas 当前选中坐标' : 'Canvas 未选中格子，使用下方手动坐标'}</small>
            </div>
            {!structureSelection ? <div className="map-size-fields">
              <label>目标行（从 1 开始）<input type="number" min="1" max={map.height} value={targetRow + 1} onChange={(event) => setStructureRowIndex(Math.max(0, Math.min(map.height - 1, Number(event.target.value) - 1 || 0)))} /></label>
              <label>目标列（从 1 开始）<input type="number" min="1" max={map.width} value={targetColumn + 1} onChange={(event) => setStructureColumnIndex(Math.max(0, Math.min(map.width - 1, Number(event.target.value) - 1 || 0)))} /></label>
            </div> : null}
            <div className="map-structure-group">
              <span>行操作</span>
              <div className="map-structure-actions">
                <button type="button" disabled={!mapDocument} onClick={() => editStructure('insert-row-above')}>上方插入一行</button>
                <button type="button" disabled={!mapDocument} onClick={() => editStructure('insert-row-below')}>下方插入一行</button>
                <button type="button" className="danger-button" disabled={!mapDocument || map.height <= 1} onClick={() => editStructure('delete-row')}>删除当前行</button>
              </div>
            </div>
            <div className="map-structure-group">
              <span>列操作</span>
              <div className="map-structure-actions">
                <button type="button" disabled={!mapDocument} onClick={() => editStructure('insert-column-left')}>左侧插入一列</button>
                <button type="button" disabled={!mapDocument} onClick={() => editStructure('insert-column-right')}>右侧插入一列</button>
                <button type="button" className="danger-button" disabled={!mapDocument || map.width <= 1} onClick={() => editStructure('delete-column')}>删除当前列</button>
              </div>
            </div>
            <div className="map-structure-note">删除含玩家 Spawn 的行或列会被阻止；删除入口、出口、阻碍或 Marker 前会先列出影响并请求确认。</div>
          </div> : null}
        </section>
      </details>
      <details className="map-inspector-group map-inspector-settings" id="map-inspector-appearance">
        <summary>视图设置</summary>
        <section id="lab-appearance-section" className="control-card controls visual-controls panel-section panel-section--appearance">
          <div className="map-editor__header"><button type="button" className="panel-collapse-button" aria-expanded={!collapsedPanelIds.has('visual')} onClick={() => toggleCollapsedId(setCollapsedPanelIds, 'visual')}><span className="panel-collapse-button__icon">{collapsedPanelIds.has('visual') ? '▸' : '▾'}</span><span className="panel-collapse-button__text"><strong>视觉参数</strong><small>仅改变 Lab 显示，不重建地图数据</small></span></button></div>
          {!collapsedPanelIds.has('visual') ? <div className="collapsible-panel-body">
          <label>格子尺寸 <strong>{cellSize}px</strong><input type="range" min="24" max="128" value={cellSize} onChange={(event) => setCellSize(Number(event.target.value))} /></label>
          <label>地图外侧留白 <strong>{canvasOuterPadding}px</strong><input type="range" min="0" max="160" step="4" value={canvasOuterPadding} onChange={(event) => setCanvasOuterPadding(Number(event.target.value))} /></label>
          <div className="map-size-fields">
            <label>最小画布宽度<input type="number" min="0" max="2400" step="20" value={minCanvasWidth} onChange={(event) => setMinCanvasWidth(Math.max(0, Math.min(2400, Number(event.target.value) || 0)))} /></label>
            <label>最小画布高度<input type="number" min="0" max="2400" step="20" value={minCanvasHeight} onChange={(event) => setMinCanvasHeight(Math.max(0, Math.min(2400, Number(event.target.value) || 0)))} /></label>
          </div>
          <label className="check"><input type="checkbox" checked={fogEnabled} onChange={(event) => setFogEnabled(event.target.checked)} />探索迷雾</label>
          <label className="check"><input type="checkbox" checked={showGrid} onChange={(event) => setShowGrid(event.target.checked)} />显示网格</label>
          <label className="check"><input type="checkbox" checked={showCoordinates} onChange={(event) => setShowCoordinates(event.target.checked)} />显示坐标</label>
          <button type="button" className="reset-button" onClick={reset}>重置编辑数据</button>
          </div> : null}
        </section>
<section className="control-card pattern-controls panel-section--appearance">
          <div className="pattern-controls__header"><button type="button" className="panel-collapse-button" aria-expanded={!collapsedPanelIds.has('patterns')} onClick={() => toggleCollapsedId(setCollapsedPanelIds, 'patterns')}><span className="panel-collapse-button__icon">{collapsedPanelIds.has('patterns') ? '▸' : '▾'}</span><span className="panel-collapse-button__text"><strong>地图图案</strong><small>资源自动扫描自 public</small></span></button><span>{Object.keys(PATTERN_MODULES).length} 个</span></div>
          {!collapsedPanelIds.has('patterns') ? <div className="collapsible-panel-body">
          <div className="pattern-rendering-control">
            <span>地图渲染方式</span>
            <div className="edge-mode-switch" role="group" aria-label="地图渲染方式">
              <button type="button" className={patternRendering === 'canvas' ? 'is-active' : ''} onClick={() => setPatternRendering('canvas')}>Canvas 简洁模式</button>
              <button type="button" className={patternRendering === 'svg' ? 'is-active' : ''} onClick={() => setPatternRendering('svg')}>SVG 素材模式</button>
            </div>
            <small>{patternRendering === 'canvas' ? '不加载 SVG，使用程序化格子、边和点' : '加载当前素材套装，并按业务 Entity 数据染色'}</small>
          </div>
          <label className="pattern-field"><span>成套主题</span><span className="pattern-select pattern-select--without-preview">
            <select value={selectedSuite} onChange={(event) => {
              const name = event.target.value;
              setSelectedSuite(name);
              const suite = suites.find((item) => item.name === name);
              if (!suite) return;
              setPatterns((current) => ({
                ...current,
                wall: suite.wall ?? current.wall,
                floor: suite.floor ?? current.floor,
                edgeNorth: suite.edge ?? current.edgeNorth,
                edgeEast: suite.edge ?? current.edgeEast,
                edgeSouth: suite.edge ?? current.edgeSouth,
                edgeWest: suite.edge ?? current.edgeWest,
                sharedEdge: suite.sharedEdge ?? current.sharedEdge,
                sharedPoint: suite.sharedPoint ?? current.sharedPoint,
              }));
            }}>
              <option value="">自定义组合</option>
              {suites.map((suite) => <option key={suite.name} value={suite.name}>{suite.name}套装</option>)}
            </select>
          </span></label>
          <div className="pattern-grid">
            {([['walls', 'wall'], ['tiles', 'floor'], ['characters', 'player'], ['events', 'event']] as const).map(([kind, key]) => (
              <label className="pattern-field" key={kind}><span>{PATTERN_LABELS[kind]}</span><span className="pattern-select">
                <img src={patterns[key]} alt="" /><select value={patterns[key]} onChange={(event) => setPatterns((current) => ({ ...current, [key]: event.target.value }))}>
                  {options[kind].map((option) => <option key={option.url} value={option.url}>{option.label}</option>)}
                </select>
              </span></label>
            ))}
          </div>
          <div className="edge-patterns">
            <div className="edge-patterns__title"><strong>格子四边</strong><span>墙边图案设置</span></div>
            <div className="edge-size-controls">
              <label><span>单格边厚度</span><strong>{Math.round(edgeThicknessRatio * 100)}%</strong><input type="range" min="0" max="0.5" step="0.01" value={edgeThicknessRatio} onChange={(event) => setEdgeThicknessRatio(Number(event.target.value))} /></label>
              <label><span>公用边厚度</span><strong>{Math.round(sharedEdgeThicknessRatio * 100)}%</strong><input type="range" min="0" max="1" step="0.01" value={sharedEdgeThicknessRatio} onChange={(event) => setSharedEdgeThicknessRatio(Number(event.target.value))} /></label>
            </div>
            <label className="pattern-field shared-edge-field"><span>中央公用边</span><span className="pattern-select">
              <img src={patterns.sharedEdge} alt="" /><select value={patterns.sharedEdge} onChange={(event) => setPatterns((current) => ({ ...current, sharedEdge: event.target.value }))}>
                {options.sharedEdges.map((option) => <option key={option.url} value={option.url}>{option.label}</option>)}
              </select>
            </span></label>
            <label className="pattern-field shared-point-field"><span>公用交汇点</span><span className="pattern-select">
              <img src={patterns.sharedPoint} alt="" /><select value={patterns.sharedPoint} onChange={(event) => setPatterns((current) => ({ ...current, sharedPoint: event.target.value }))}>
                {options.sharedPoints.map((option) => <option key={option.url} value={option.url}>{option.label}</option>)}
              </select>
            </span></label>
            <div className="edge-mode-switch" role="group" aria-label="格子四边调整模式">
              <button type="button" className={edgeEditMode === 'linked' ? 'is-active' : ''} onClick={() => setEdgeEditMode('linked')}>统一调整</button>
              <button type="button" className={edgeEditMode === 'individual' ? 'is-active' : ''} onClick={() => setEdgeEditMode('individual')}>单独调整</button>
            </div>
            {edgeEditMode === 'linked' ? (
              <label className="pattern-field"><span>全部四边</span><span className="pattern-select">
                <img src={patterns.edgeNorth} alt="" /><select value={patterns.edgeNorth} onChange={(event) => {
                  const url = event.target.value;
                  setPatterns((current) => ({ ...current, edgeNorth: url, edgeEast: url, edgeSouth: url, edgeWest: url }));
                }}>
                  {options.edges.map((option) => <option key={option.url} value={option.url}>{option.label}</option>)}
                </select>
              </span></label>
            ) : (
              <div className="edge-patterns__grid">
                {([['北边', 'edgeNorth'], ['东边', 'edgeEast'], ['南边', 'edgeSouth'], ['西边', 'edgeWest']] as const).map(([label, key]) => (
                  <label className="pattern-field" key={key}><span>{label}</span><span className="pattern-select">
                    <img src={patterns[key]} alt="" /><select value={patterns[key]} onChange={(event) => setPatterns((current) => ({ ...current, [key]: event.target.value }))}>
                      {options.edges.map((option) => <option key={option.url} value={option.url}>{option.label}</option>)}
                    </select>
                  </span></label>
                ))}
              </div>
            )}
          </div>
          </div> : null}
        </section>
      </details></>}
    status={<div className="map-frame__footer editor-status-bar">
            <span>坐标 <strong>{canvasSelection ? `${canvasSelection.x}, ${canvasSelection.y}` : '—'}</strong></span>
            <span><strong>{uniqueBatchSelections.length}</strong> 个对象</span>
            <span><strong>{map.width} × {map.height}</strong></span>
            <span className={hasUnsavedCurrentPreset ? 'is-dirty' : 'is-saved'}>{hasUnsavedCurrentPreset ? '尚未保存' : '已保存'}</span>
            <details className="entity-legend-menu"><summary>Entity 图例</summary><div>{ENTITY_TYPE_DEFINITIONS.map((definition) => <span className="entity-color-legend__item" key={definition.type} title={definition.type}><i style={{ background: definition.labAppearance.color }} />{definition.label}</span>)}<span className="entity-color-legend__item" title="没有注册 Entity 类型或尚未迁移的数据"><i style={{ background: '#94a3b8' }} />未注册数据</span></div></details>
          </div>}
    issuesCount={validationIssues.length}
    issues={validationIssues.length ? <ul>{validationIssues.map((issue, index) => <li key={index}>{issue.message}</li>)}</ul> : <p>当前地图校验通过。</p>}
  >
    <div className={`map-scroll${painting.visible ? ' is-painting' : ''}${entityViewMode === 'entities' ? ' map-scroll--3d' : ''}`}>
      {painting.panel}
      <div className="map-surface" ref={observation.surface}>
            {entityViewMode === 'overview' && <DungeonMapCanvas
              {...observation.props}
              {...painting.props}
              {...(mapDocument ? { document: mapDocument } : { map })}
              cellSize={cellSize}
              viewportKey={activePresetKey}
              controls={controls}
              outerPadding={canvasOuterPadding}
              minCanvasWidth={minCanvasWidth}
              minCanvasHeight={minCanvasHeight}
              showGrid={showGrid}
              showCoordinates={showCoordinates}
              patterns={patterns}
              patternRendering={patternRendering}
              entityViewMode={entityViewMode}
              entityTypeColors={ENTITY_TYPE_COLORS}
              edgeThicknessRatio={edgeThicknessRatio}
              sharedEdgeThicknessRatio={sharedEdgeThicknessRatio}
              selectionMode={selectionMode}
              selections={canvasSelections}
              selectedEntityId={selectedEntityId}
              onSelectionsChange={next => {
                if (painting.capturing || observation.isolated || pendingMutationPlan) return;
                if (next.length === 1 && observation.selectCovered(next[0])) return;
                setSelectedEntityId('');setSelectedComponentId('');handleCanvasSelectionsChange(next);
              }}
              onEntitySelect={selectEntityAt}
              onEntityMove={handleEntityMove}
              keyboardEnabled={false}
            />}
            {mapDocument && <DungeonMapCanvas3D
              document={mapDocument}
              active={entityViewMode === 'entities'}
              flat={dimension === '2d'}
              game={contentMode === 'game'}
              entityTypeColors={ENTITY_TYPE_COLORS}
              selections={canvasSelections}
              selectedEntityId={selectedEntityId}
              selectionMode={selectionMode}
              showGrid={showGrid}
              showCoordinates={showCoordinates}
              cellSize={cellSize}
              edgeThicknessRatio={edgeThicknessRatio}
              sharedEdgeThicknessRatio={sharedEdgeThicknessRatio}
              key={activePresetKey}
              viewportKey={activePresetKey}
              controls={controls}
              onSelectionsChange={(next) => {
                setSelectedEntityId('');
                setSelectedComponentId('');
                handleCanvasSelectionsChange(next);
              }}
              onEntitySelect={selectEntityAt}
              onEntityMove={handleEntityMove}
            />}
        {observation.overlays}
      </div>
      <div className="map-navigation" role="group" aria-label="画布导航">
        <span>{entityViewMode === 'overview' ? '滚轮缩放 · 中键或空格拖动平移' : (dimension === '3d' ? '左键旋转 · 右键平移' : '拖动平移') + ' · 滚轮缩放 · Alt 拖动复制'}</span>
        <button aria-label="缩小地图" onClick={() => controls.navigate('out')}>−</button>
        <input ref={percent} aria-label="缩放百分比" inputMode="decimal" title="输入百分比，回车确认"
          onFocus={e => e.currentTarget.select()}
          onBlur={e => {
            const input = e.currentTarget;
            const value = Number(input.value.replace('%', '').trim());
            if (Number.isFinite(value) && value > 0 && value !== Number(input.dataset.percent)) controls.navigate(value / 100);
            input.value = input.dataset.percent + '%';
          }}
          onKeyDown={e => {
            if (e.key === 'Escape') e.currentTarget.value = e.currentTarget.dataset.percent + '%';
            if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
          }} />
        <button aria-label="放大地图" onClick={() => controls.navigate('in')}>＋</button>
        <button title="原始比例 (1)" onClick={() => controls.navigate(1)}>1:1</button>
        {entityViewMode === 'overview' && <>
          <button title="聚焦选区 (F)" disabled={!canvasSelections.length} onClick={() => controls.navigate('focus')}>聚焦</button>
          <button title="适应全图 (Shift + F)" onClick={() => { observation.closeIsolation();controls.navigate('fit'); }}>适应</button>
        </>}
      </div>
    </div>
  </DungeonMapWorkbench>;
};
