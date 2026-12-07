import { createRoot } from 'react-dom/client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { SceneEditor } from '@/core/scene-editor';
import { SceneEditorHierarchy, SceneEditorToolbar, useSceneEditor } from '@/core/scene-editor/SceneEditorPanels';
import { ObjectHierarchy, InspectorPanel, InspectorSection, type EditorHierarchyDropIntent } from '@/core/ui/editor-kit';
import { openCommandMenuAtPoint, type CommandMenuEntry } from '@/core/ui/menu';
import { loadModelAssetManifestByExtension, readBundledModelAssetPaths } from '@/core/resources';
import { readBundledResourceAssetPaths } from '@/core/resources/resourceManifest';
import type { SceneEnvironmentPreset } from '@/core/scene/sceneEnvironment.types';
import { applyEnvironmentBatchFields, applyEnvironmentFields, commonEnvironmentFields, environmentFields, environmentTarget, fieldValue, formatField, type EnvironmentField, type EnvironmentVectorChanges } from './sceneEnvironmentFields';
import { modelAssetMenuEntries } from './modelAssetMenu';
import { copyEnvironmentSelection, type EnvironmentObjectClipboard } from './sceneEnvironmentClipboard';
import type { EnvironmentObjectKind } from './sceneEnvironmentObjects';
import type { EnvironmentModelAssetProperties } from './sceneEnvironmentAdapter';
import { environmentNodeEntries, environmentParentCandidates } from '@/core/scene/sceneEnvironment.hierarchy';
import { EnvironmentSelection } from './sceneEnvironmentSelection';
import { MODEL_TEXTURE_SLOTS, parseModelMaterialBindings, type ModelMaterialBindings } from '@/core/model/material/modelMaterialBindings';
import { formatTextureBytes, type EnvironmentTextureStats } from './sceneEnvironmentTextureStats';
import type { UvCoverage } from './sceneEnvironmentUvCoverage';
import type { EnvironmentMaterialEntry } from './sceneEnvironmentMaterials';
import type { EnvironmentTextureEntry } from './sceneEnvironmentTextures';
import { EnvironmentWorkspace, WorkspaceButtons, createWorkspacePreferences } from './sceneEnvironmentWorkspace';
import { environmentShaderPreviews, type EnvironmentShaderPreview, type PixelStyle } from './sceneEnvironmentToonPreview';
import { outlineWidthLimit, outlineWidthRange, pressureWidthLimit, type OutlineBrush, type OutlineStyle } from '@/core/render-outline';

const outlineBrushLabels: Record<OutlineBrush, string> = {
  hard: '硬笔', pressure: '毛笔（粗细变化）', dry: '干墨', wash: '淡墨',
};
export type EnvironmentEditorHost = {
  read(): SceneEnvironmentPreset | undefined; write(preset: SceneEnvironmentPreset): void;
  create(kind: EnvironmentObjectKind, modelPath?: string, parentId?: string | null): void;
  remove(ids: readonly string[]): boolean;
  paste(clipboard: EnvironmentObjectClipboard, parentId: string | null, preserveIds: boolean): boolean;
  reparent(id: string, parentId: string | null): void; shadowKeys(): string[];
  canMove(intent: EditorHierarchyDropIntent): boolean; move(intent: EditorHierarchyDropIntent): void;
  markersVisible(): boolean; setMarkersVisible(visible: boolean): void;
  modelAssetProperties(id: string): EnvironmentModelAssetProperties | undefined;
  faceCount?(id: string): number | undefined;
  modelTextureStats?(id: string): EnvironmentTextureStats | undefined;
  modelUvCoverage?(id: string): UvCoverage | undefined;
  setUvCoverageVisible?(visible: boolean): void;
  materials?(): EnvironmentMaterialEntry[];
  textures?(): EnvironmentTextureEntry[];
  resourceUvCoverage?(id: string): UvCoverage | undefined;
  setSelectionEdges?(ids: readonly string[], visible: boolean): void;
  modelMaterials?(id: string): { gltfMaterialIndex: number; name: string; textures: Record<string, string | null> }[];
  shaderPreview(id: string): { mode: EnvironmentShaderPreview; supportsToon: boolean; supportsPixel: boolean; pixel: PixelStyle; outline: Readonly<OutlineStyle> } | undefined;
  setPixelStyle(id: string, field: keyof PixelStyle, value: number): void;
  setShaderPreview(id: string, mode: EnvironmentShaderPreview): Promise<void>;
  setOutlineStyle(id: string, change: Partial<OutlineStyle>): void;
};

const modelExtension = /\.(glb|gltf)$/i;
let modelPaths = readBundledModelAssetPaths().filter(path => modelExtension.test(path));
let modelRefreshStarted = 0;
let modelRefreshPending: Promise<void> | null = null;
let objectClipboard: { content: EnvironmentObjectClipboard; cut: boolean } | null = null;
function refreshModelPaths() {
  if (modelRefreshPending || Date.now() - modelRefreshStarted < 30_000) return;
  modelRefreshStarted = Date.now();
  modelRefreshPending = loadModelAssetManifestByExtension(modelExtension)
    .then(paths => { modelPaths = paths; })
    .finally(() => { modelRefreshPending = null; });
}

export function openEnvironmentCreateMenu(x: number, y: number, host: EnvironmentEditorHost, selectedId: string | null = null, selectedIds: readonly string[] = selectedId ? [selectedId] : []) {
  const preset = host.read();
  if (!preset || (selectedId && selectedId !== 'scene' && !environmentNodeEntries(preset).some(entry => entry.id === selectedId))) {
    return;
  }
  refreshModelPaths();
  const parentId = selectedId && selectedId !== 'scene' && !selectedId.startsWith('light:') ? selectedId : null;
  const objectIds = selectedIds.filter(id => id !== 'scene');
  const copySelection = () => copyEnvironmentSelection(host.read()!, objectIds);
  const entry = (kind: EnvironmentObjectKind, label: string): CommandMenuEntry => ({ id: `create-${kind}`, label, action: () => host.create(kind, undefined, parentId) });
  const modelEntries = modelAssetMenuEntries(modelPaths, path => host.create('model', path, parentId));
  openCommandMenuAtPoint(x, y, [
    entry('empty', '添加空节点'), entry('rig', '添加 Rig'), entry('socket', '添加 Socket 挂点'),
    { id: 'geometry', label: '添加几何体', children: [entry('ground', '地面'), entry('box', '方盒'), entry('cylinder', '圆柱')] },
    { id: 'model', label: '添加模型', disabled: modelEntries.length === 0, children: modelEntries },
    { id: 'light', label: '添加光源', children: [entry('hemispheric', '半球光'), entry('directional', '方向光'), entry('point', '点光')] },
    { type: 'separator' },
    { id: 'copy', label: '复制对象', disabled: !objectIds.length, action: () => { objectClipboard = { content: copySelection(), cut: false }; } },
    { id: 'cut', label: '剪切对象', disabled: !objectIds.length, action: () => {
      const content = copySelection();
      if (host.remove(objectIds)) objectClipboard = { content, cut: true };
    } },
    { id: 'paste', label: parentId ? '粘贴到此节点' : '粘贴到根层级', disabled: !objectClipboard, action: () => {
      if (objectClipboard && host.paste(objectClipboard.content, parentId, objectClipboard.cut) && objectClipboard.cut) objectClipboard = null;
    } },
    { id: 'delete', label: '删除对象', danger: true, disabled: !objectIds.length, action: () => { host.remove(objectIds); } },
    ...(selectedId && selectedId !== 'scene' ? [{ id: 'move-root', label: '移至根层级（保持世界姿态）', action: () => { try { host.reparent(selectedId, null); } catch { /* Host reports the failure in the scene status. */ } } }] : []),
  ], parentId ? '在此节点下添加' : '添加场景对象');
}

function ParentField({ editor, host, preset, id }: { editor: SceneEditor; host: EnvironmentEditorHost; preset: SceneEnvironmentPreset; id: string }) {
  const current = String(environmentTarget(preset, id).parentId ?? '');
  const [parent, setParent] = useState(current);
  const [error, setError] = useState('');
  return <InspectorSection title="父子关系" subtitle="变换字段相对于父节点；改父级保持世界姿态">
    <fieldset disabled={!editor.enabled} className="environment-fields">
      <label><span>父节点</span><select aria-label="父节点" value={parent} onChange={event => setParent(event.target.value)}>
        <option value="">场景根层级</option>
        {environmentParentCandidates(preset, id).map(entry => <option key={entry.id} value={entry.id}>{entry.definition.name} · {entry.id}</option>)}
      </select></label>
      <button disabled={parent === current} onClick={() => { try { host.reparent(id, parent || null); setError(''); } catch (error) { setError(error instanceof Error ? error.message : String(error)); } }}>应用父节点</button>
    </fieldset>
    {error && <p role="alert">{error}</p>}
  </InspectorSection>;
}

const vectorDefaults = (path: string): [string, string, string] => path === 'scaling' ? ['1', '1', '1'] : ['0', '0', '0'];
function VectorField({ field, value, onChange }: { field: EnvironmentField; value: string; onChange(value: string): void }) {
  const defaults = vectorDefaults(field.path);
  const [axes, setAxes] = useState<[string, string, string]>(() => {
    if (!value) return defaults;
    const parsed = JSON.parse(value) as [number, number, number];
    return parsed.map(String) as [string, string, string];
  });
  const updateAxis = (index: number, text: string) => {
    const next = [...axes] as [string, string, string];
    next[index] = text;
    setAxes(next);
    const numbers = next.map(Number);
    onChange(next.every(part => part.trim() !== '') && numbers.every(Number.isFinite)
      ? JSON.stringify(numbers) : `[${next.join(',')}]`);
  };
  return <div className="environment-vector-field">
    <div className="environment-vector-caption"><span>{field.label}</span>{field.optional && (value
      ? <button type="button" title={`清空${field.label}，使用运行时默认值`} aria-label={`${field.label}使用默认值`} onClick={() => { setAxes(defaults); onChange(''); }}>默认</button>
      : <small title="未设置，使用运行时默认值">默认</small>)}</div>
    <div className="environment-vector-axes">
      {(['X', 'Y', 'Z'] as const).map((axis, index) => <label key={axis} className="environment-vector-axis" data-axis={axis.toLowerCase()}>
        <b>{axis}</b><input aria-label={`${field.label} ${axis}`} type="number" step="any" value={axes[index]} onChange={event => updateAxis(index, event.currentTarget.value)} />
      </label>)}
    </div>
  </div>;
}
function MaterialForm({ editor, host, preset, id }: { editor: SceneEditor; host: EnvironmentEditorHost; preset: SceneEnvironmentPreset; id: string }) {
  const [texturePaths] = useState(() => readBundledResourceAssetPaths().filter(path => /\.(png|jpe?g|webp)$/i.test(path)));
  const model = preset.models.find(m => `model:${m.id}` === id)!;
  const [bindings, setBindings] = useState<ModelMaterialBindings>(() => structuredClone(model.materialOverrides ?? []));
  const [advanced,setAdvanced] = useState(JSON.stringify(bindings,null,2));
  const [error,setError] = useState('');
  const set = (next: ModelMaterialBindings) => { setBindings(next); setAdvanced(JSON.stringify(next,null,2)); };
  const edit = (index: number, slot: typeof MODEL_TEXTURE_SLOTS[number], path: string) => {
    const next = structuredClone(bindings); let b = next.find(b => b.selector.gltfMaterialIndex === index);
    if (!b) { b = { selector: { gltfMaterialIndex: index }, textures: {} }; next.push(b); }
    b.textures ??= {}; if (!path) delete b.textures[slot]; else if (path === '__remove__') b.textures[slot] = null; else b.textures[slot] = { ...b.textures[slot], path };
    set(next);
  };
  return <InspectorSection title="材质与共享贴图" subtitle="按 glTF 材质索引绑定；空路径继承原模型">
    <fieldset disabled={!editor.enabled} className="environment-fields">
      <datalist id="model-shared-texture-paths">{texturePaths.map(path => <option key={path} value={path} />)}</datalist>
      {(host.modelMaterials?.(id) ?? []).map(material => <div key={material.gltfMaterialIndex}>
        <b>#{material.gltfMaterialIndex} · {material.name}</b>
        {MODEL_TEXTURE_SLOTS.map(slot => { const value = bindings.find(b => b.selector.gltfMaterialIndex === material.gltfMaterialIndex)?.textures?.[slot];
          return <label key={slot}><span>{slot}</span><input list="model-shared-texture-paths" aria-label={`材质 ${material.gltfMaterialIndex} ${slot}`} placeholder={material.textures[slot] ?? '继承（无贴图）'} value={value?.path ?? ''} onChange={e => edit(material.gltfMaterialIndex,slot,e.target.value)} />
            <small>{value === null ? '显式移除' : value ? '实例覆盖' : '继承模型'}</small>
            <button onClick={() => edit(material.gltfMaterialIndex,slot,'')}>恢复继承</button><button onClick={() => edit(material.gltfMaterialIndex,slot,'__remove__')}>移除贴图</button></label>; })}
      </div>)}
      <details><summary>UV、采样、透明参数（JSON）</summary><textarea aria-label="材质覆盖 JSON" rows={10} value={advanced} onChange={e => setAdvanced(e.target.value)} />
        <p>uvSet 0–5；offset/scale 为二元数组；rotation 为弧度；wrapU/V：0 裁切、1 重复、2 镜像；alphaMode：OPAQUE / MASK / BLEND。</p></details>
      <button onClick={() => { try { const overrides = parseModelMaterialBindings(JSON.parse(advanced)); const next = structuredClone(preset); next.models.find(m => m.id === model.id)!.materialOverrides = overrides; host.write(next); setError(''); } catch (e) { setError(String(e)); } }}>应用材质并预览</button>
      <button onClick={() => set([])}>全部恢复继承</button>
    </fieldset>{error && <p role="alert">{error}</p>}
  </InspectorSection>;
}
function DeclarationForm({ editor, host, preset }: { editor: SceneEditor; host: EnvironmentEditorHost; preset: SceneEnvironmentPreset }) {
  const id = editor.selectedId;
  const target = environmentTarget(preset, id);
  const fields = environmentFields(preset, id, host.shadowKeys());
  const initial = Object.fromEntries(fields.map(f => [f.path, formatField(fieldValue(target, f.path), f.type)]));
  const [values, setValues] = useState(initial);
  const [resetVersion, setResetVersion] = useState(0);
  const [error, setError] = useState('');
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  const type = target.geometry as { primitive: string } | undefined ?? target.light as { primitive: string } | undefined;
  const asset = id?.startsWith('model:') ? host.modelAssetProperties(id) : undefined;
  const textureStats = id?.startsWith('model:') ? host.modelTextureStats?.(id) : undefined;
  const shaderPreview = id?.startsWith('model:') ? host.shaderPreview(id) : undefined;
  const pressureRange = shaderPreview?.outline.brush === 'pressure' ? outlineWidthRange(shaderPreview.outline) : undefined;
  return <InspectorPanel title={String(target.name)} status={dirty ? '未应用' : '草稿预览'}>
    {id?.startsWith('model:') && <InspectorSection title="着色预览" subtitle="临时效果，不写入预设">
      <fieldset disabled={!editor.enabled || shaderPreview === undefined} className="environment-fields">
        <label><span>着色模式</span>
          <select aria-label="着色模式" value={shaderPreview?.mode ?? 'source'} onChange={event => {
            void host.setShaderPreview(id, event.currentTarget.value as EnvironmentShaderPreview);
          }}>
            {Object.entries(environmentShaderPreviews).map(([mode, settings]) =>
              <option key={mode} value={mode} disabled={mode === 'pixel' ? !shaderPreview?.supportsPixel : settings.shading !== 'source' && !shaderPreview?.supportsToon}>{settings.label}</option>)}
          </select>
        </label>
        {shaderPreview?.mode === 'pixel' && ([
          ['cell', '像素大小', 2, 12, 1],
          ['grain', '颗粒强度', 0, 1, 0.05],
          ['shades', '明暗档数', 2, 12, 1],
          ['texture', '原贴图强度', 0, 1, 0.05],
        ] as const).map(([field, label, min, max, step]) =>
          <label key={field}><span>{label}</span><input aria-label={label} type="range" min={min} max={max} step={step}
            value={shaderPreview.pixel[field]} onChange={event => host.setPixelStyle(id, field, event.currentTarget.valueAsNumber)} />
            <output>{shaderPreview.pixel[field]}{field === 'cell' ? ' px' : ''}</output></label>)}
        {shaderPreview && environmentShaderPreviews[shaderPreview.mode].outline && <>
          <label><span>{pressureRange ? '毛笔基准线宽' : '细描边宽度'}</span>
            <input aria-label="细描边宽度" type="range" min={1} max={outlineWidthLimit} step={1} value={shaderPreview.outline.width}
              aria-valuetext={pressureRange ? `基准 ${shaderPreview.outline.width} 像素，范围 ${pressureRange.min} 到 ${pressureRange.max} 像素` : `${shaderPreview.outline.width} 像素`}
              onChange={event => host.setOutlineStyle(id, { width: event.currentTarget.valueAsNumber })} />
            <output>{shaderPreview.outline.width} px</output>
          </label>
          {pressureRange && <>
            <label><span>最小线宽</span><input aria-label="最小线宽" type="range" min={0} max={shaderPreview.outline.width} step={0.5} value={pressureRange.min}
              onChange={event => host.setOutlineStyle(id, { minWidth: event.currentTarget.valueAsNumber })} /><output>{pressureRange.min} px</output></label>
            <label><span>最大线宽</span><input aria-label="最大线宽" type="range" min={shaderPreview.outline.width} max={pressureWidthLimit} step={0.5} value={pressureRange.max}
              onChange={event => host.setOutlineStyle(id, { maxWidth: event.currentTarget.valueAsNumber })} /><output>{pressureRange.max} px</output></label>
          </>}
          <label><span>平滑描边（抗锯齿）</span><input aria-label="平滑描边" type="checkbox" checked={shaderPreview.outline.smooth}
            onChange={event => host.setOutlineStyle(id, { smooth: event.currentTarget.checked })} /></label>
          <label><span>描边颜色</span><input aria-label="描边颜色" type="color" value={shaderPreview.outline.color}
            onChange={event => host.setOutlineStyle(id, { color: event.currentTarget.value })} /></label>
          <label><span>描线笔触</span><select aria-label="描线笔触" value={shaderPreview.outline.brush}
            onChange={event => host.setOutlineStyle(id, { brush: event.currentTarget.value as OutlineBrush })}>
            {Object.entries(outlineBrushLabels).map(([brush, label]) => <option key={brush} value={brush}>{label}</option>)}
          </select></label>
        </>}
      </fieldset>
    </InspectorSection>}
    {id && id !== 'scene' && <ParentField editor={editor} host={host} preset={preset} id={id} />}
    <InspectorSection title={id && id !== 'scene' ? `声明 · ${type?.primitive ?? (id.startsWith('transform:') ? target.role ?? 'empty' : 'model')}` : '场景配置'} subtitle={String(target.id ?? preset.presetKey)}>
      <p>编辑后点击“应用并预览”。位置、旋转与缩放相对于父节点；旋转使用弧度。改父节点会放弃尚未应用的字段输入。</p>
      <fieldset disabled={!editor.enabled} className="environment-fields">
        {fields.map(f => f.type === 'vector'
          ? <VectorField key={`${f.path}:${resetVersion}`} field={f} value={values[f.path]} onChange={value => setValues(current => ({ ...current, [f.path]: value }))} />
          : <label key={f.path}><span>{f.label}{f.optional ? '（可选）' : ''}</span>
          {f.type === 'boolean' || f.type === 'select' ? <select aria-label={f.label} value={values[f.path]} onChange={e => setValues({ ...values, [f.path]: e.target.value })}>
            {f.optional && <option value="">默认 / 不设置</option>}{(f.type === 'boolean' ? ['true', 'false'] : f.options ?? []).map(option => <option key={option} value={option}>{option === 'true' ? '是' : option === 'false' ? '否' : option}</option>)}
          </select> : f.type === 'json' ? <textarea aria-label={f.label} rows={5} value={values[f.path]} onChange={e => setValues({ ...values, [f.path]: e.target.value })} />
            : <input aria-label={f.label} type={f.type === 'number' ? 'number' : 'text'} step={f.integer ? 1 : 'any'} min={f.min} value={values[f.path]} onChange={e => setValues({ ...values, [f.path]: e.target.value })} />}
        </label>)}
        <button disabled={!dirty} onClick={() => { try { host.write(applyEnvironmentFields(preset, id, fields, values)); setError(''); } catch (e) { setError(String(e)); } }}>应用并预览</button>
        <button disabled={!dirty} onClick={() => { setValues(initial); setResetVersion(version => version + 1); setError(''); }}>放弃输入</button>
      </fieldset>
      {error && <p role="alert" style={{ color: '#ff9d9d' }}>{error}</p>}
      <p>应用后可撤销 / 重做；“保存预设”只保存当前场景。未应用输入不写入文件。</p>
    </InspectorSection>
    {textureStats && <InspectorSection title="纹理统计" subtitle={`${textureStats.textures.length} 张 · ${formatTextureBytes(textureStats.bytes)}${textureStats.unknown ? ` + ${textureStats.unknown} 张无法估算` : ''}`}>
      <p>按此模型引用的 GPU 纹理去重，估算包含 mipmap；共享纹理在场景汇总中只计一次。</p>
      <div className="environment-texture-details">
        {textureStats.textures.length ? textureStats.textures.map((texture, index) => <div className="environment-texture-entry" key={index}>
          <span title={texture.name}>{texture.name}</span>
          <small>{texture.resolution} · {texture.bytes === null ? '无法估算' : formatTextureBytes(texture.bytes)} · {texture.mipmaps ? '含 mipmap' : '无 mipmap'}</small>
        </div>) : <span>此模型未引用纹理。</span>}
      </div>
    </InspectorSection>}
    {id?.startsWith('model:') && <MaterialForm key={JSON.stringify(preset.models)} editor={editor} host={host} preset={preset} id={id} />}
    {asset && <InspectorSection title="模型资产校正" subtitle="共享资产属性 · 只读" defaultOpen={false}>
      <p>模型资源的原点、旋转和缩放校正；实例变换在上方编辑。</p>
      <div className="environment-asset-properties">
        {([['position', '原点偏移'], ['rotation', '资产旋转（弧度）'], ['scaling', '资产缩放']] as const).map(([key, label]) => <div key={key} className="environment-vector-field">
          <span className="environment-vector-caption">{label}</span><div className="environment-vector-axes">
            {(['X', 'Y', 'Z'] as const).map((axis, index) => <label key={axis}><span>{axis}</span><input readOnly aria-label={`${label} ${axis}`} value={Number(asset[key][index].toFixed(6))} /></label>)}
          </div>
        </div>)}
      </div>
    </InspectorSection>}
  </InspectorPanel>;
}
function BatchForm({ editor, host, preset, ids }: { editor: SceneEditor; host: EnvironmentEditorHost; preset: SceneEnvironmentPreset; ids: string[] }) {
  const fields = commonEnvironmentFields(preset, ids, host.shadowKeys());
  const targets = ids.map(id => environmentTarget(preset, id));
  const [scalar, setScalar] = useState<Record<string, string>>({});
  const [vectors, setVectors] = useState<EnvironmentVectorChanges>({});
  const [error, setError] = useState('');
  const dirty = Object.keys(scalar).length > 0 || Object.keys(vectors).length > 0;
  const same = (values: unknown[]) => values.every(value => JSON.stringify(value) === JSON.stringify(values[0]));
  return <InspectorPanel title={`已选择 ${ids.length} 个对象`} status={dirty ? '批量修改未应用' : '共同属性'}>
    <InspectorSection title="批量赋予属性" subtitle="只显示所有选中对象都具有的字段">
      <p>混合值留空显示；只修改填写过的字段。向量可单独修改 X/Y/Z，其他轴保持各对象原值。应用后可一步撤销。</p>
      <fieldset disabled={!editor.enabled} className="environment-fields">
        {fields.length ? fields.map(field => {
          if (field.type === 'vector') {
            const values = targets.map(target => fieldValue(target, field.path));
            return <div className="environment-vector-field" key={field.path}><span className="environment-vector-caption">{field.label}</span><div className="environment-vector-axes">
              {(['X', 'Y', 'Z'] as const).map((axis, index) => {
                const axisValues = values.map(value => Array.isArray(value) ? value[index] : field.path === 'scaling' ? 1 : 0);
                const override = vectors[field.path]?.[index as 0 | 1 | 2];
                return <label key={axis} className="environment-vector-axis" data-axis={axis.toLowerCase()}><b>{axis}</b><input aria-label={`批量${field.label} ${axis}`} type="number" step="any" placeholder={same(axisValues) ? '' : '混合'} value={override ?? (same(axisValues) ? String(axisValues[0]) : '')} onChange={event => { const text = event.currentTarget.value; setVectors(current => {
                  const next = { ...current }, axes = { ...next[field.path] };
                  if (text === '') delete axes[index as 0 | 1 | 2]; else axes[index as 0 | 1 | 2] = text;
                  if (Object.keys(axes).length) next[field.path] = axes; else delete next[field.path];
                  return next;
                }); }} /></label>;
              })}
            </div></div>;
          }
          const values = targets.map(target => fieldValue(target, field.path));
          const mixed = !same(values);
          const value = scalar[field.path] ?? (mixed && (field.type === 'select' || field.type === 'boolean') ? '__mixed__' : mixed ? '' : formatField(values[0], field.type));
          return <label key={field.path}><span>{field.label}{mixed ? ' · 混合值' : ''}</span>
            {field.type === 'select' || field.type === 'boolean' ? <select aria-label={`批量${field.label}`} value={value} onChange={event => setScalar(current => ({ ...current, [field.path]: event.target.value }))}>
              {mixed && !Object.hasOwn(scalar, field.path) && <option value="__mixed__" disabled>混合值（未修改）</option>}
              {field.optional && <option value="">默认 / 不设置</option>}
              {(field.type === 'boolean' ? ['true', 'false'] : field.options ?? []).map(option => <option key={option} value={option}>{option === 'true' ? '是' : option === 'false' ? '否' : option}</option>)}
            </select> : field.type === 'json' ? <textarea aria-label={`批量${field.label}`} rows={4} placeholder={mixed ? '混合值' : ''} value={value} onChange={event => setScalar(current => ({ ...current, [field.path]: event.target.value }))} />
              : <input aria-label={`批量${field.label}`} type={field.type === 'number' ? 'number' : 'text'} step={field.integer ? 1 : 'any'} min={field.min} placeholder={mixed ? '混合值' : ''} value={value} onChange={event => setScalar(current => ({ ...current, [field.path]: event.target.value }))} />}
            {field.optional && field.type !== 'select' && field.type !== 'boolean' && <button type="button" onClick={() => setScalar(current => ({ ...current, [field.path]: '' }))}>设为默认</button>}
          </label>;
        }) : <p>所选对象没有可共同编辑的属性。</p>}
        <button disabled={!dirty} onClick={() => { try { host.write(applyEnvironmentBatchFields(preset, ids, scalar, vectors, host.shadowKeys())); setError(''); } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); } }}>批量应用并预览</button>
        <button disabled={!dirty} onClick={() => { setScalar({}); setVectors({}); setError(''); }}>放弃输入</button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <p>多选时 Gizmo 仍只作用于最后选中的对象；批量修改请使用上方字段。</p>
    </InspectorSection>
  </InspectorPanel>;
}
function EnvironmentInspector({ editor, host, selection }: { editor: SceneEditor; host: EnvironmentEditorHost; selection: EnvironmentSelection }) {
  useSceneEditor(editor);
  const ids = useSyncExternalStore(selection.subscribe, selection.getSnapshot);
  const preset = host.read();
  if (!preset) return <p>请选择并加载场景。</p>;
  if (ids.length > 1) return <BatchForm key={`${preset.presetKey}:${ids.join('|')}:${JSON.stringify(preset)}`} editor={editor} host={host} preset={preset} ids={ids} />;
  // Preserve unsubmitted text across runtime refreshes; reset only on selection/document changes.
  return <DeclarationForm key={`${preset.presetKey}:${editor.selectedId}:${JSON.stringify(preset)}`} editor={editor} host={host} preset={preset} />;
}
type HierarchyDisplay = { faces: boolean; types: boolean; textureSizes: boolean; uvCoverage: boolean; textureMemory: boolean };
function EnvironmentToolbar({ editor, host, display, changeDisplay }: { editor: SceneEditor; host: EnvironmentEditorHost; display: HierarchyDisplay; changeDisplay(key: keyof HierarchyDisplay): void }) {
  useSceneEditor(editor);
  return <div className="environment-toolbar"><SceneEditorToolbar editor={editor} />
    <button aria-pressed={host.markersVisible()} onClick={() => host.setMarkersVisible(!host.markersVisible())}>挂点标记</button>
    <button aria-pressed={display.faces} title="显示所有对象自身的三角面数" onClick={() => changeDisplay('faces')}>面数</button>
    <button aria-pressed={display.textureSizes} title="显示模型纹理分辨率" onClick={() => changeDisplay('textureSizes')}>纹理尺寸</button>
    <button aria-pressed={display.textureMemory} title="显示材质和纹理引用资源的估算显存" onClick={() => changeDisplay('textureMemory')}>纹理显存</button>
    <button aria-pressed={display.uvCoverage} title="按需分析并显示模型 UV 覆盖率估算" onClick={() => changeDisplay('uvCoverage')}>UV 覆盖率</button>
    <button aria-pressed={display.types} title="显示列表中的对象种类" onClick={() => changeDisplay('types')}>对象种类</button>
  </div>;
}
function TextureVisual({ texture, large = false }: { texture: EnvironmentTextureEntry; large?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!texture.image || !canvas.current) return;
    try {
      const size = large ? 256 : 32; canvas.current.width = canvas.current.height = size;
      const scale = Math.min(size / texture.image.width, size / texture.image.height);
      if (scale > 0 && Number.isFinite(scale)) canvas.current.getContext('2d')?.drawImage(texture.image, (size - texture.image.width * scale) / 2, (size - texture.image.height * scale) / 2, texture.image.width * scale, texture.image.height * scale);
    } catch { /* Closed or unavailable decoded images keep an empty preview. */ }
  }, [texture.image, large]);
  const className = large ? 'environment-texture-preview' : 'environment-texture-thumbnail';
  if (texture.image) return <canvas ref={canvas} className={className} role="img" aria-label={`${texture.name} 预览`} />;
  if (texture.preview) return <img className={className} src={texture.preview} loading="lazy" alt={large ? texture.name : ''} onError={event => { event.currentTarget.style.visibility = 'hidden'; }} />;
  return large ? <p>此纹理没有可直接预览的图像。</p> : <>▧</>;
}
export function mountEnvironmentEditor(editor: SceneEditor, host: EnvironmentEditorHost) {
  const selection = new EnvironmentSelection(editor);
  const hierarchy = createRoot(document.getElementById('scene-hierarchy')!);
  const inspector = createRoot(document.getElementById('scene-inspector')!);
  const toolbar = createRoot(document.getElementById('scene-toolbar')!);
  const preferences = createWorkspacePreferences();
  let materialId: string | null = null;
  const materialListeners = new Set<() => void>();
  const subscribeMaterial = (listener: () => void) => { materialListeners.add(listener); return () => { materialListeners.delete(listener); }; };
  const getMaterial = () => materialId;
  const chooseMaterial = (id: string | null) => {
    materialId = id; materialListeners.forEach(listener => listener());
    const entry = host.materials?.().find(entry => entry.id === id) ?? host.textures?.().find(entry => entry.id === id);
    if (entry) selection.replace(entry.objectIds);
  };
  const syncEdges = () => host.setSelectionEdges?.(selection.ids, preferences.getSnapshot().edges);
  const unsubscribeEdges = preferences.subscribe(syncEdges);
  const unsubscribeSelection = selection.subscribe(() => {
    const entry = host.materials?.().find(entry => entry.id === materialId) ?? host.textures?.().find(entry => entry.id === materialId);
    if (entry && (entry.objectIds.length !== selection.ids.length || entry.objectIds.some(id => !selection.ids.includes(id)))) chooseMaterial(null);
    syncEdges();
  });
  const unsubscribeEditor = editor.subscribe(syncEdges);
  let display: HierarchyDisplay;
  try {
    const saved = JSON.parse(localStorage.getItem('scene-environment-lab:hierarchy-display:v1') ?? '{}');
    display = { faces: saved?.faces === true, types: saved?.types !== false, textureSizes: saved?.textureSizes === true, uvCoverage: saved?.uvCoverage === true, textureMemory: saved?.textureMemory !== false };
  } catch { display = { faces: false, types: true, textureSizes: false, uvCoverage: false, textureMemory: true }; }
  const displayListeners = new Set<() => void>();
  const subscribeDisplay = (listener: () => void) => { displayListeners.add(listener); return () => { displayListeners.delete(listener); }; };
  const getDisplay = () => display;
  const changeDisplay = (key: keyof HierarchyDisplay) => {
    display = { ...display, [key]: !display[key] };
    if (key === 'uvCoverage') host.setUvCoverageVisible?.(display.uvCoverage);
    try { localStorage.setItem('scene-environment-lab:hierarchy-display:v1', JSON.stringify(display)); } catch { /* Session preferences still work when storage is unavailable. */ }
    displayListeners.forEach(listener => listener());
  };
  function Toolbar() {
    const currentDisplay = useSyncExternalStore(subscribeDisplay, getDisplay);
    return <div className="environment-toolbar-workspace"><EnvironmentToolbar editor={editor} host={host} display={currentDisplay} changeDisplay={changeDisplay} /><div className="environment-toolbar"><WorkspaceButtons preferences={preferences} /></div></div>;
  }
  function Hierarchy() {
    const ids = useSyncExternalStore(selection.subscribe, selection.getSnapshot);
    const display = useSyncExternalStore(subscribeDisplay, getDisplay);
    return <div className="environment-hierarchy-menu-area" onContextMenu={event => { event.preventDefault(); void openEnvironmentCreateMenu(event.clientX, event.clientY, host); }}>
      <SceneEditorHierarchy editor={editor} selectedIds={ids} enableRangeSelection showTypeLabels={display.types}
        renderRowMetadata={id => {
          const count = display.faces ? host.faceCount?.(id) : undefined;
          const textures = display.textureSizes ? host.modelTextureStats?.(id)?.textures : undefined;
          const sizes = textures ? [...new Set(textures.map(texture => texture.resolution.replaceAll(' ', '')))] : [];
          const uv = display.uvCoverage && id.startsWith('model:') ? host.modelUvCoverage?.(id) : undefined;
          return <>
            {display.uvCoverage && id.startsWith('model:') && <small className="environment-hierarchy-uv-coverage" title={uv?.detail ?? '正在后台分析 UV 覆盖率'}>
              {uv ? uv.percent === null ? 'UV —' : `UV ${uv.percent.toFixed(1)}%` : 'UV …'}
            </small>}
            {textures && <small className="environment-hierarchy-texture-size" title={textures.length ? textures.map(texture => `${texture.name}: ${texture.resolution}`).join('\n') : '此模型未引用纹理'}>
              {sizes.length ? `${sizes[0]}${sizes.length > 1 ? ` +${sizes.length - 1}种` : ''}` : '无纹理'}
            </small>}
            {count !== undefined && <small className="environment-hierarchy-face-count" title="当前对象自身的三角面数，不含挂载的其他对象">{count.toLocaleString()} 面</small>}
          </>;
        }}
        onSelectionChange={(next, mode) => { chooseMaterial(null); selection.change(next, mode); }} canDrop={host.canMove} onMove={host.move}
        onContextMenu={(event, id) => { event.preventDefault(); event.stopPropagation(); chooseMaterial(null); if (!selection.ids.includes(id)) selection.replace([id]); void openEnvironmentCreateMenu(event.clientX, event.clientY, host, id, selection.ids); }} />
    </div>;
  }
  function Materials() {
    useSceneEditor(editor);
    const chosen = useSyncExternalStore(subscribeMaterial, getMaterial);
    const display = useSyncExternalStore(subscribeDisplay, getDisplay);
    const ids = useSyncExternalStore(selection.subscribe, selection.getSnapshot);
    const entries = host.materials?.() ?? [];
    const entry = entries.find(entry => entry.id === chosen);
    useEffect(() => {
      if (!chosen?.startsWith('material:')) return;
      if (!entry) chooseMaterial(null);
      else selection.replace(entry.objectIds);
    }, [entry, chosen]);
    return <ObjectHierarchy className="environment-material-list" eyebrow="MATERIALS" title="材质" searchPlaceholder="搜索材质" emptyLabel="当前场景没有材质" rootIds={entries.map(entry => entry.id)}
      items={Object.fromEntries(entries.map(entry => [entry.id, { id: entry.id, label: entry.name, icon: '◈', parentId: null, childIds: [], draggable: false }]))}
      selectedIds={chosen?.startsWith('material:') ? [chosen] : chosen?.startsWith('texture:') ? host.textures?.().find(texture => texture.id === chosen)?.materialIds ?? [] : entries.filter(entry => entry.objectIds.some(id => ids.includes(id))).map(entry => entry.id)} renderRowMetadata={id => {
        const entry = entries.find(entry => entry.id === id)!;
        const uv = host.resourceUvCoverage?.(id);
        const shared = host.textures?.().filter(texture => texture.materialIds.includes(id) && texture.materialIds.length > 1).length ?? 0;
        return <>
          {display.textureMemory && <small title={`去重纹理估算显存；${entry.textures.unknown} 张无法估算；${shared} 张纹理被其他材质共享`}>{formatTextureBytes(entry.textures.bytes)}{entry.textures.unknown ? ' +?' : ''}{shared ? ' 共享' : ''}</small>}
          {display.uvCoverage && <small title={uv?.detail ?? '正在后台合并所有使用者的 UV 区域'}>{uv ? uv.percent === null ? 'UV —' : `UV ${uv.percent.toFixed(1)}%` : 'UV …'}</small>}
          <small title={`${entry.modelCount} 个模型、${entry.geometryCount} 个几何体 · ${entry.kind} · ${entry.id}`}>{entry.modelCount} 模型{entry.geometryCount ? ` / ${entry.geometryCount} 几何` : ''}</small>
        </>;
      }} onSelectionChange={ids => chooseMaterial(ids[0] ?? null)} onClearSelection={() => { chooseMaterial(null); selection.replace([]); }} />;
  }
  function Textures() {
    useSceneEditor(editor);
    const chosen = useSyncExternalStore(subscribeMaterial, getMaterial), display = useSyncExternalStore(subscribeDisplay, getDisplay);
    const ids = useSyncExternalStore(selection.subscribe, selection.getSnapshot), entries = host.textures?.() ?? [];
    const entry = entries.find(entry => entry.id === chosen);
    useEffect(() => { if (!chosen?.startsWith('texture:')) return; if (!entry) chooseMaterial(null); else selection.replace(entry.objectIds); }, [entry, chosen]);
    return <ObjectHierarchy className="environment-texture-list" eyebrow="TEXTURES" title="纹理" searchPlaceholder="搜索纹理" emptyLabel="当前场景没有纹理" rootIds={entries.map(entry => entry.id)}
      items={Object.fromEntries(entries.map(entry => [entry.id, { id: entry.id, label: entry.name, searchText: `${entry.name} ${entry.usages.join(' ')} ${entry.id}`, parentId: null, childIds: [], draggable: false,
        icon: <TextureVisual texture={entry} /> }]))}
      selectedIds={chosen?.startsWith('texture:') ? [chosen] : entries.filter(entry => chosen?.startsWith('material:') ? entry.materialIds.includes(chosen) : entry.objectIds.some(id => ids.includes(id))).map(entry => entry.id)}
      renderRowMetadata={id => { const entry = entries.find(entry => entry.id === id)!, uv = host.resourceUvCoverage?.(id); return <>
        <small title={entry.resolution}>{entry.resolution.replaceAll(' ', '')}</small>
        {display.textureMemory && <small>{entry.bytes === null ? '未知' : formatTextureBytes(entry.bytes)}</small>}
        {display.uvCoverage && <small title={uv?.detail ?? '正在后台合并所有使用者的 UV 区域'}>{uv ? uv.percent === null ? 'UV —' : `UV ${uv.percent.toFixed(1)}%` : 'UV …'}</small>}
      </>; }} onSelectionChange={ids => chooseMaterial(ids[0] ?? null)} onClearSelection={() => { chooseMaterial(null); selection.replace([]); }} />;
  }
  function Inspector() {
    useSceneEditor(editor);
    const chosen = useSyncExternalStore(subscribeMaterial, getMaterial);
    const display = useSyncExternalStore(subscribeDisplay, getDisplay);
    const texture = host.textures?.().find(entry => entry.id === chosen);
    if (texture) return <InspectorPanel title={texture.name} status="纹理关联选择"><InspectorSection title="纹理信息" subtitle={texture.id}>
      <TextureVisual texture={texture} large />
      <p>{texture.resolution} · {texture.bytes === null ? '无法估算显存' : formatTextureBytes(texture.bytes)} · {texture.mipmaps ? '含 mipmap' : '无 mipmap'}</p>
      <p>用途：{texture.usages.join('、')}。{texture.materialIds.length} 个材质、{texture.objectIds.length} 个对象引用。</p>
      {display.uvCoverage && <p title={host.resourceUvCoverage?.(texture.id)?.detail}>UV 覆盖率：{host.resourceUvCoverage?.(texture.id)?.percent === null ? '无法估算' : host.resourceUvCoverage?.(texture.id) ? `${host.resourceUvCoverage(texture.id)!.percent!.toFixed(1)}%` : '正在分析'}</p>}
    </InspectorSection><InspectorSection title="引用材质"><div className="environment-material-users">{texture.materialIds.map(id => <button key={id} onClick={() => chooseMaterial(id)}>{host.materials?.().find(entry => entry.id === id)?.name ?? id}</button>)}</div></InspectorSection>
      <InspectorSection title="引用对象"><div className="environment-material-users">{texture.objectIds.map(id => <button key={id} onClick={() => { chooseMaterial(null); selection.replace([id]); }}>{editor.objects().find(object => object.id === id)?.name ?? id}</button>)}</div></InspectorSection></InspectorPanel>;
    const material = host.materials?.().find(entry => entry.id === chosen);
    if (!material) return <EnvironmentInspector editor={editor} host={host} selection={selection} />;
    return <InspectorPanel title={material.name} status="材质关联选择"><InspectorSection title="材质信息" subtitle={`${material.kind} · ${material.id}`}>
      <p>{material.modelCount} 个模型、{material.geometryCount} 个几何体使用此材质。</p>
      <p>{material.textures.textures.length} 张纹理 · {formatTextureBytes(material.textures.bytes)}{material.textures.unknown ? ` + ${material.textures.unknown} 张无法估算` : ''}</p>
      {display.uvCoverage && <p title={host.resourceUvCoverage?.(material.id)?.detail}>UV 覆盖率：{host.resourceUvCoverage?.(material.id)?.percent === null ? '无法估算' : host.resourceUvCoverage?.(material.id) ? `${host.resourceUvCoverage(material.id)!.percent!.toFixed(1)}%` : '正在分析'}</p>}
      <p>关联对象已选中；点击对象列表可切回对象属性。Gizmo 作用于最后一个选中对象。</p>
      <div className="environment-texture-details">{material.textures.textures.map((texture, index) => <div className="environment-texture-entry" key={index}><span title={texture.name}>{texture.name}</span><small>{texture.resolution} · {texture.bytes === null ? '无法估算' : formatTextureBytes(texture.bytes)}</small></div>)}</div>
    </InspectorSection><InspectorSection title="使用此材质的对象"><div className="environment-material-users">{material.objectIds.map(id => <button key={id} onClick={() => { chooseMaterial(null); selection.replace([id]); }}>{editor.objects().find(object => object.id === id)?.name ?? id}</button>)}</div></InspectorSection></InspectorPanel>;
  }
  hierarchy.render(<EnvironmentWorkspace preferences={preferences} objects={<Hierarchy />} materials={<Materials />} textures={<Textures />} />);
  inspector.render(<Inspector />);
  toolbar.render(<Toolbar />);
  host.setUvCoverageVisible?.(display.uvCoverage);
  return { selection, dispose: () => { unsubscribeEdges(); unsubscribeSelection(); unsubscribeEditor(); host.setSelectionEdges?.([], false); hierarchy.unmount(); inspector.unmount(); toolbar.unmount(); selection.dispose(); } };
}
