import {
  ArcRotateCamera,
  Color4,
  Engine,
  Scene,
  Vector3,
} from '@babylonjs/core';
import type { ISceneEnvironmentComponent } from '@/core/entity/components/scene-environment.component';
import { createCameraLabController } from '@/core/camera/cameraLabController';
import { createFloatingCameraControlPanel } from '@/core/ui/FloatingCameraControlPanel';
import { createSceneEnvironmentAsync } from '@/core/scene/createSceneEnvironment';
import { warmupSceneRendering } from '@/core/scene/sceneRenderWarmup';
import { updateSceneModelMaterials, isModelMaterialOnlyChange } from '@/core/scene/updateSceneModelMaterials';
import legacyPages from './legacyGalleryPages.json';
import { migrateGalleryPreferences } from './modelLibrary';
import sceneCatalog from '@/config/sceneEnvironmentCatalog.json';
import { createPresetCatalogMenu } from '@/core/presetCatalog/presetCatalogMenu';
import { parseSceneEnvironmentPresetLibrary } from '@/core/scene/sceneEnvironment.parser';
import { parseShadowQualityPresetLibrary } from '@/core/scene/shadowQualityPreset.parser';
import { resolveShadowQuality } from '@/core/scene/resolveShadowQuality';
import type { SceneEnvironmentInstance, SceneEnvironmentPresetLibrary, SceneEnvironmentPreset } from '@/core/scene/sceneEnvironment.types';
import type { ShadowQualityPresetLibrary } from '@/core/scene/shadowQualityPreset.types';
import type { ModelEntity } from '@/core/model';
import { SceneEnvironmentDocument } from '@/core/scene-environment-editor/SceneEnvironmentDocument';
import { syncGroundObject } from '@/core/scene/groundMaterial';
import { isGroundMaterialOnlyChange } from '@/core/scene-environment-editor/groundFields';
import { loadSceneEnvironmentDeclarations } from '@/core/scene/sceneEnvironment.loader';
import { validateScenePresetKey, type SceneEnvironmentDeclarations } from '@/core/scene/sceneEnvironment.catalog';
import { loadConfig } from '@/core/config';
import { SceneEditor } from '@/core/scene-editor';
import { createEnvironmentAdapter } from './sceneEnvironmentAdapter';
import { isEnvironmentTransformOnlyChange, singleArrayResize } from './sceneEnvironmentTransformPreview';
import { moveEnvironmentNode, reparentEnvironmentNode } from './sceneEnvironmentHierarchy';
import type { EditorHierarchyDropIntent } from '@/core/ui/editor-kit';
import { mountEnvironmentEditor, openEnvironmentCreateMenu } from './sceneEnvironmentEditorView';
import { addEnvironmentObject, type EnvironmentObjectKind } from './sceneEnvironmentObjects';
import { deleteEnvironmentSelection, pasteEnvironmentSelection, type EnvironmentObjectClipboard } from './sceneEnvironmentClipboard';
import { collectModelTextureStats, formatTextureBytes } from './sceneEnvironmentTextureStats';
import { modelUvTextures, meshesUvTextures, type UvCoverage, type UvTexture } from './sceneEnvironmentUvCoverage';
import { collectEnvironmentTextures, releaseTexturePreviews } from './sceneEnvironmentTextures';
import { collectEnvironmentMaterials } from './sceneEnvironmentMaterials';
import { createEnvironmentSelectionEdges } from './sceneEnvironmentSelectionEdges';
import { canPreviewToon, createPreviewShading, defaultPixelStyle, environmentShaderPreviews, type EnvironmentShaderPreview, type PixelStyle } from './sceneEnvironmentToonPreview';
import { createPixelLayer } from './sceneEnvironmentPixelPreview';
import { getSceneOutline, defaultOutlineStyle, outlineBrushes, outlineWidthLimit, pressureWidthLimit,
  type OutlineRegistration, type OutlineStyle } from '@/core/render-outline';
import './scene-environment-editor.css';

const requireElement = <T extends Element>(selector: string, constructor: { new(): T }): T => {
  const element = document.querySelector(selector);
  if (!(element instanceof constructor)) throw new Error(`缺少页面元素：${selector}`);
  return element;
};

document.querySelectorAll<HTMLDetailsElement>('.scene-domain details[id]').forEach(panel => {
  const key = 'scene-environment.panels.v1.' + panel.id;
  try {
    const saved = localStorage.getItem(key);
    if (saved !== null) panel.open = saved === 'true';
  } catch { /* Keep the HTML defaults when storage is unavailable. */ }
  panel.addEventListener('toggle', () => {
    try { localStorage.setItem(key, String(panel.open)); } catch { /* Session only. */ }
  });
});

const canvas = requireElement('#preview', HTMLCanvasElement);
const stage = requireElement('#stage', HTMLElement);
const presetSelect = requireElement('#preset', HTMLSelectElement);
const presetTrigger = requireElement('#preset-trigger', HTMLButtonElement);
const presetStar = requireElement('#preset-star', HTMLButtonElement);
const catalogNamespace = 'scene-environment.catalog.v1';
migrateGalleryPreferences(catalogNamespace, legacyPages);
const presetMenu = createPresetCatalogMenu(sceneCatalog, catalogNamespace, presetTrigger, presetStar, key => {
  presetSelect.value = key;
  presetSelect.dispatchEvent(new Event('change', { bubbles: true }));
  void loadByComponentPresetKey(key).then(() => {
    // A failed candidate must not leave the title and favorite button pointing at it.
    if (!disposed && activeKey === key && currentInstance && currentInstance.presetKey !== key && !loadButton.disabled) {
      activeKey = presetSelect.value = currentInstance.presetKey;
      presetSelect.dispatchEvent(new Event('change', { bubbles: true }));
      editor.refresh();
    }
  });
}, (key, name) => {
  validateScenePresetKey(key);
  if (Object.keys(rawLibrary).some(existing => existing.toLowerCase() === key.toLowerCase())) throw new Error('该场景 Key 已存在');
  const next = { ...rawLibrary, [key]: {
    presetKey: key, name, clearColor: '#26323d', objects: [], models: [],
    lights: [{ id:'ambient', name:'环境光', intensity:1, color:'#ffffff',
      light:{ primitive:'hemispheric', direction:[0,1,0], groundColor:'#66737f' } }],
  } };
  resolvedHistory.set(next, parseSceneEnvironmentPresetLibrary(next));
  creationKeys.set(next, { key, previous: activeKey });
  history.set(next);
});
const loadButton = requireElement('#load', HTMLButtonElement);
const reloadPresetButton = requireElement('#reload-preset', HTMLButtonElement);
const currentSceneKeyInput = requireElement('#current-scene-key', HTMLInputElement);
const copySceneKeyButton = requireElement('#copy-scene-key', HTMLButtonElement);
const csmDebugToggle = requireElement('#csm-debug', HTMLInputElement);
const csmDebugHint = requireElement('#csm-debug-hint', HTMLDivElement);
const statusElement = requireElement('#status', HTMLDivElement);
const modelCountElement = requireElement('#model-count', HTMLElement);
const modelAverageFacesElement = requireElement('#model-average-faces', HTMLElement);
const modelTotalFacesElement = requireElement('#model-total-faces', HTMLElement);
const textureCountElement = requireElement('#texture-count', HTMLElement);
const textureAverageElement = requireElement('#texture-average-memory', HTMLElement);
const textureTotalElement = requireElement('#texture-total-memory', HTMLElement);
const componentJson = requireElement('#component-json', HTMLPreElement);
const presetJson = requireElement('#preset-json', HTMLPreElement);

const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
const scene = new Scene(engine);
const babylonCamera = new ArcRotateCamera('sceneEnvironmentLabCamera', -Math.PI / 4, 1.05, 105, Vector3.Zero(), scene);
const cameraController = createCameraLabController(babylonCamera);
const cameraPanel = createFloatingCameraControlPanel(stage, cameraController, { initialCollapsed: true });
cameraPanel.element.style.top = "72px";
cameraPanel.element.style.borderRadius = "2px";
cameraPanel.element.style.background = "var(--panel)";
cameraPanel.element.style.maxWidth = 'calc(100% - 32px)';
const applyPresetView = (view?: SceneEnvironmentPreset['previewCamera']) => {
  if (view) {
    const aspect = Math.max(1, engine.getRenderWidth()) / Math.max(1, engine.getRenderHeight());
    const size = view.orthographicSize * Math.max(1, 1.25 / aspect);
    cameraController.setView({
      projection: 'orthographic',
      orbitCenter: new Vector3(...view.target),
      orbitYaw: view.yaw,
      orbitPitchDeg: view.pitch,
      orbitRadius: Math.max(36, view.orthographicSize * 2),
      orthographicSize: size,
      viewLocked: false,
    });
  } else {
    cameraController.resetInitialPose();
  }
  cameraPanel.syncFromController();
};
const toolbarResizeObserver = new ResizeObserver(() => {
  const top = Math.max(72, document.getElementById('scene-toolbar')!.offsetHeight + 8);
  cameraPanel.element.style.top = `${top}px`;
  cameraPanel.element.style.maxHeight = `calc(100% - ${top + 16}px)`;
  engine.resize();
});
toolbarResizeObserver.observe(document.getElementById('scene-toolbar')!);

let arrayDragging = false;
const drag = { active: false, pointerId: -1, x: 0, y: 0 };
const pointerDown = (event: PointerEvent) => {
  if (arrayDragging || editor.editing || event.button !== 0) return;
  if (cameraController.state.lookControlMode === 'pointerLock') {
    void canvas.requestPointerLock?.();
    return;
  }
  drag.active = true;
  drag.pointerId = event.pointerId;
  drag.x = event.clientX;
  drag.y = event.clientY;
  canvas.setPointerCapture(event.pointerId);
  canvas.style.cursor = 'grabbing';
};
const pointerMove = (event: PointerEvent) => {
  if (editor.editing || !drag.active || drag.pointerId !== event.pointerId) return;
  cameraController.handlePointerDelta(event.clientX - drag.x, event.clientY - drag.y);
  drag.x = event.clientX;
  drag.y = event.clientY;
  cameraPanel.syncFromController();
};
const pointerEnd = (event: PointerEvent) => {
  if (editor.editing || !drag.active || drag.pointerId !== event.pointerId) return;
  drag.active = false;
  drag.pointerId = -1;
  canvas.style.cursor = 'grab';
  if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
};
const lockedPointerMove = (event: MouseEvent) => {
  if (!editor.editing && document.pointerLockElement === canvas) cameraController.handlePointerDelta(event.movementX, event.movementY);
};
const pointerLockChange = () => {
  canvas.style.cursor = document.pointerLockElement === canvas ? 'none' : 'grab';
};
const isTypingTarget = (target: EventTarget | null): boolean => (
  target instanceof HTMLInputElement
  || target instanceof HTMLSelectElement
  || target instanceof HTMLTextAreaElement
  || (target instanceof HTMLElement && target.isContentEditable)
);
const keyDown = (event: KeyboardEvent) => {
  if (isTypingTarget(event.target) || !['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE'].includes(event.code)) return;
  cameraController.keys.add(event.code);
  event.preventDefault();
};
const keyUp = (event: KeyboardEvent) => cameraController.keys.delete(event.code);
const wheel = (event: WheelEvent) => {
  if (arrayDragging || editor.editing || cameraController.state.mode !== 'orbit') return;
  event.preventDefault();
  cameraController.handleWheel(event.deltaY);
  cameraPanel.syncFromController();
};
const resize = () => engine.resize();

canvas.style.cursor = 'grab';
canvas.addEventListener('pointerdown', pointerDown);
canvas.addEventListener('pointermove', pointerMove);
canvas.addEventListener('pointerup', pointerEnd);
canvas.addEventListener('pointercancel', pointerEnd);
canvas.addEventListener('wheel', wheel, { passive: false });
document.addEventListener('mousemove', lockedPointerMove);
document.addEventListener('pointerlockchange', pointerLockChange);
window.addEventListener('keydown', keyDown);
window.addEventListener('keyup', keyUp);
window.addEventListener('resize', resize);

let library: SceneEnvironmentPresetLibrary = {};
let shadowQualityLibrary: ShadowQualityPresetLibrary = {};
let currentInstance: SceneEnvironmentInstance | null = null;
let previewPreset: SceneEnvironmentPreset | null = null;
let loadGeneration = 0;
let loadAbort: AbortController | null = null;
let warmupInProgress = false;
let reloadInProgress = false;
let binding: ReturnType<typeof createEnvironmentAdapter> | null = null;
let textureStats: ReturnType<typeof collectModelTextureStats> | undefined;
let materialEntries: ReturnType<typeof collectEnvironmentMaterials> = [];
let textureEntries: ReturnType<typeof collectEnvironmentTextures> = [];
const shaderPreviewModes = new WeakMap<ModelEntity, EnvironmentShaderPreview>();
const pixelStyles = new WeakMap<ModelEntity, PixelStyle>();
const pixelLayers = new Map<number, ReturnType<typeof createPixelLayer>>();
function pixelStyle(entity: ModelEntity) {
  let style = pixelStyles.get(entity);
  if (!style) { style = { ...defaultPixelStyle }; pixelStyles.set(entity, style); }
  return style;
}
function refreshPixelPreview() {
  const groups = new Map<number, ModelEntity['meshes']>();
  for (const { entity } of currentInstance?.models ?? []) {
    if (shaderPreviewModes.get(entity) !== 'pixel') continue;
    const cell = pixelStyle(entity).cell;
    const meshes = groups.get(cell) ?? [];
    meshes.push(...entity.meshes.filter(mesh => mesh.getTotalVertices() > 0));
    groups.set(cell, meshes);
  }
  // Release previous masks before moving a model to another grid.
  for (const [cell, layer] of pixelLayers) {
    const meshes = groups.get(cell);
    if (meshes) layer.releaseExcept(meshes);
    else { layer.dispose(); pixelLayers.delete(cell); }
  }
  for (const [cell, meshes] of groups) {
    const layer = pixelLayers.get(cell) ?? createPixelLayer(scene, cell);
    layer.setMeshes(meshes);
    pixelLayers.set(cell, layer);
  }
}
const outlineStyles = new WeakMap<ModelEntity, OutlineStyle>();
const outlineRegistrations = new Map<ModelEntity, OutlineRegistration>();
function refreshOutlinePreview() {
  const outlined = new Set<ModelEntity>();
  for (const { entity } of currentInstance?.models ?? []) {
    if (!environmentShaderPreviews[shaderPreviewModes.get(entity) ?? 'source'].outline) continue;
    const meshes = entity.meshes.filter(mesh => mesh.getTotalVertices() > 0);
    if (!meshes.length) continue;
    outlined.add(entity);
    const style = outlineStyles.get(entity) ?? defaultOutlineStyle;
    const registration = outlineRegistrations.get(entity);
    if (registration) registration.update({ meshes, style });
    else outlineRegistrations.set(entity, getSceneOutline(scene).register({ root: entity.root, meshes, style }));
  }
  for (const [entity, registration] of outlineRegistrations) {
    if (outlined.has(entity)) continue;
    registration.dispose();
    outlineRegistrations.delete(entity);
  }
}
function clearModelPreviewLayers() {
  pixelLayers.forEach(layer => layer.dispose());
  pixelLayers.clear();
  outlineRegistrations.forEach(registration => registration.dispose());
  outlineRegistrations.clear();
}
const selectionEdges = createEnvironmentSelectionEdges(scene, id => {
  if (!currentInstance) return [];
  if (id.startsWith('model:')) return currentInstance.models.find(model => `model:${model.definition.id}` === id)?.entity.meshes ?? [];
  const mesh = currentInstance.groundMeshes?.get(id);
  return mesh ? [mesh] : [];
});
const uvCoverage = new Map<string, UvCoverage>();
let uvEnabled = false;
let uvWorker: Worker | undefined;
function analyzeUvCoverage() {
  uvWorker?.terminate(); uvWorker = undefined;
  if (!uvEnabled || !currentInstance) return;
  const meshes = [...currentInstance.models.flatMap(model => model.entity.meshes), ...[...(currentInstance.groundMeshes?.values() ?? [])]];
  const tasks: { id: string; make(): UvTexture[] }[] = [
    ...currentInstance.models.map(model => ({ id: `model:${model.definition.id}`, make: () => modelUvTextures(model.entity) })),
    ...materialEntries.map(material => ({ id: material.id, make: () => meshesUvTextures(meshes, material.id) })),
    ...textureEntries.map(texture => ({ id: texture.id, make: () => meshesUvTextures(meshes, undefined, texture.id) })),
  ];
  const pending = tasks.filter(task => !uvCoverage.has(task.id));
  if (!pending.length) return;
  const worker = new Worker(new URL('./sceneEnvironmentUvCoverage.worker.ts', import.meta.url), { type: 'module' });
  uvWorker = worker;
  const next = () => {
    if (uvWorker !== worker || !uvEnabled) return;
    const task = pending.shift();
    if (!task) { worker.terminate(); uvWorker = undefined; return; }
    const id = task.id;
    try { worker.postMessage({ id, textures: task.make() }); }
    catch { uvCoverage.set(id, { percent: null, detail: 'UV 数据无法分析' }); editor.refresh(); setTimeout(next, 0); }
  };
  worker.onmessage = (event: MessageEvent<{ id: string; coverage: UvCoverage }>) => {
    if (uvWorker !== worker) return;
    uvCoverage.set(event.data.id, event.data.coverage); editor.refresh(); setTimeout(next, 0);
  };
  worker.onerror = () => {
    if (uvWorker !== worker) return;
    for (const task of tasks) if (!uvCoverage.has(task.id)) uvCoverage.set(task.id, { percent: null, detail: 'UV 分析线程启动失败' });
    worker.terminate(); uvWorker = undefined; editor.refresh();
  };
  setTimeout(next, 0);
}
function refreshFaceStats(instance: SceneEnvironmentInstance) {
  const modelCount = instance.models.length;
  const modelTotalFaces = instance.models.reduce((total, model) => total + (binding!.faceCount(`model:${model.definition.id}`) ?? 0), 0);
  modelCountElement.textContent = modelCount.toLocaleString();
  modelAverageFacesElement.textContent = (modelCount ? modelTotalFaces / modelCount : 0).toLocaleString(undefined, { maximumFractionDigits: 1 });
  modelTotalFacesElement.textContent = modelTotalFaces.toLocaleString();
}
function refreshTextureStats() {
  if (!currentInstance) return;
  refreshOutlinePreview();
  refreshPixelPreview();
  textureStats = collectModelTextureStats(currentInstance);
  materialEntries = collectEnvironmentMaterials(currentInstance);
  releaseTexturePreviews(textureEntries);
  textureEntries = collectEnvironmentTextures(currentInstance);
  uvCoverage.clear(); analyzeUvCoverage();
  const { summary } = textureStats, known = summary.textures.length - summary.unknown;
  textureCountElement.textContent = summary.textures.length.toLocaleString();
  textureAverageElement.textContent = known ? formatTextureBytes(summary.bytes / known) : summary.unknown ? '无法估算' : '0 KiB';
  textureTotalElement.textContent = `${formatTextureBytes(summary.bytes)}${summary.unknown ? ` + ${summary.unknown} 张无法估算` : ''}`;
  textureAverageElement.title = summary.unknown ? `仅按 ${known} 张可估算纹理计算平均值` : '按去重后的全部模型纹理计算平均值';
}
let savedSnapshot = '';
let rawLibrary: SceneEnvironmentDeclarations = {};
let savedDeclarations: SceneEnvironmentDeclarations = {};
let activeKey = '';
let previewQueued = false;
let pendingSelectionId: string | null = null;
let markersVisible = true;
const resolvedHistory = new WeakMap<SceneEnvironmentDeclarations, SceneEnvironmentPresetLibrary>();
const creationKeys = new WeakMap<SceneEnvironmentDeclarations, { key: string; previous: string }>();
const history = new SceneEnvironmentDocument({}, value => {
  const previous = creationKeys.get(rawLibrary);
  const created = creationKeys.get(value);
  // Saving registers the key on disk. Undoing past its creation must not hide it.
  for (const key of Object.keys(savedDeclarations)) {
    if (!Object.hasOwn(value, key)) value = { ...value, [key]: savedDeclarations[key] };
  }
  const catalogChanged = Object.keys(rawLibrary).length !== Object.keys(value).length;
  rawLibrary = value;
  library = resolvedHistory.get(value) ?? parseSceneEnvironmentPresetLibrary(value);
  resolvedHistory.set(value, library);
  if (catalogChanged) {
    if (created) activeKey = created.key;
    if (!Object.hasOwn(library, activeKey)) activeKey = previous?.previous ?? Object.keys(library)[0];
    updatePresetChoices(activeKey);
  }
  presetJson.textContent = JSON.stringify(library[currentInstance?.presetKey ?? ''], null, 2);
  setStatus('场景预设草稿已更新；点击保存预设写入配置');
  if (!previewQueued) {
    previewQueued = true;
    queueMicrotask(() => { previewQueued = false; void loadByComponentPresetKey(activeKey, { previewChanges: true }); });
  }
}, (a, b) => a === b || Object.keys(a).length === Object.keys(b).length
  && Object.keys(a).every(key => a[key] === b[key] || JSON.stringify(a[key]) === JSON.stringify(b[key])));
const editor = new SceneEditor(scene, {
  objects: () => currentInstance?.presetKey === activeKey ? binding?.adapter.objects() ?? [] : [],
  preview: (edit, value) => binding?.adapter.preview?.(edit, value),
  commit: (edit, value) => binding?.adapter.commit(edit, value),
  cancel: edit => binding?.adapter.cancel?.(edit),
  sync: id => binding?.adapter.sync?.(id),
  undo: () => history.undo(), redo: () => history.redo(),
}, { cameraInput: suspended => { drag.active = false; cameraController.keys.clear(); cameraController.setInputEnabled(!suspended); }, resetView: () => applyPresetView(previewPreset?.previewCamera) });
const writePreset = (preset: SceneEnvironmentPreset) => {
  const prepared = history.prepare(preset, rawLibrary, library);
  const next = prepared.declarations, resolved = prepared.library;
  for (const scenePreset of Object.values(resolved)) for (const light of scenePreset.lights) {
    if (!('shadow' in light) || !light.shadow) continue;
    const settings = resolveShadowQuality(light.shadow, shadowQualityLibrary);
    if (settings.enabled && settings.generator.type === 'cascaded' && light.light.primitive !== 'directional') throw new Error('CSM 仅支持方向光');
  }
  const candidate = resolved[activeKey];
  resolvedHistory.set(next, resolved);
  if (currentInstance && previewPreset && currentInstance.presetKey === activeKey && isModelMaterialOnlyChange(previewPreset,candidate)) {
    loadAbort?.abort(); const abort = new AbortController(); loadAbort = abort; const generation = ++loadGeneration;
    editor.cancel(); editor.enabled = false; editor.refresh(); setStatus('正在准备材质资源……');
    void updateSceneModelMaterials(currentInstance,previewPreset,candidate,abort.signal).then(() => {
      if (generation !== loadGeneration || disposed) return;
      previewPreset = candidate; refreshTextureStats(); history.set(next);
    }).catch(error => { if (generation === loadGeneration) setStatus(`材质更新失败，保留旧效果与声明：${String(error)}`,true); })
      .finally(() => { if (generation === loadGeneration) { editor.enabled = true; editor.refresh(); } });
    return;
  }
  history.set(next);
};
// Pointer dragover can fire many times without changing its semantic placement.
let dropPreview: { preset: SceneEnvironmentPreset; signature: string; result?: SceneEnvironmentPreset; error?: unknown } | undefined;
const prepareMove = (preset: SceneEnvironmentPreset, intent: EditorHierarchyDropIntent) => {
  const signature = JSON.stringify([intent.sourceIds, intent.targetId, intent.parentId, intent.placement]);
  if (!dropPreview || dropPreview.preset !== preset || dropPreview.signature !== signature) {
    try { dropPreview = { preset, signature, result: moveEnvironmentNode(preset, intent) }; }
    catch (error) { dropPreview = { preset, signature, error }; }
  }
  if (dropPreview.error) throw dropPreview.error;
  return dropPreview.result!;
};
const findPreviewModel = (id: string) => currentInstance?.presetKey === activeKey
  ? currentInstance.models.find(model => `model:${model.definition.id}` === id)?.entity
  : undefined;
const getShaderPreview = (id: string) => {
  const entity = findPreviewModel(id);
  if (!entity) return undefined;
  return {
    mode: shaderPreviewModes.get(entity) ?? 'source',
    supportsPixel: engine.webGLVersion >= 2,
    pixel: pixelStyle(entity),
    supportsToon: entity.meshes.some(mesh => mesh.getTotalVertices() > 0 && mesh.subMeshes?.some(part => canPreviewToon(part.getMaterial()))),
    outline: outlineStyles.get(entity) ?? defaultOutlineStyle,
  };
};
const setShaderPreview = async (id: string, mode: EnvironmentShaderPreview) => {
  const entity = findPreviewModel(id);
  const model = previewPreset?.models.find(model => `model:${model.id}` === id);
  const current = getShaderPreview(id);
  if (!editor.enabled || !entity || !model || !current || current.mode === mode) return;
  const { shading, label } = environmentShaderPreviews[mode];
  if (shading === 'pixel' ? !current.supportsPixel : shading !== 'source' && !current.supportsToon) return;
  if (shading === environmentShaderPreviews[current.mode].shading) {
    shaderPreviewModes.set(entity, mode);
    refreshOutlinePreview();
    editor.refresh();
    setStatus(`当前模型着色预览：${label}`);
    return;
  }

  loadAbort?.abort();
  const abort = new AbortController();
  loadAbort = abort;
  const generation = ++loadGeneration;
  editor.cancel();
  editor.enabled = false;
  editor.refresh();
  setStatus('正在准备着色预览……');
  try {
    const prepared = await entity.prepareMaterialBindings(model.materialOverrides, abort.signal, createPreviewShading(shading, pixelStyle(entity)));
    try {
      abort.signal.throwIfAborted();
      prepared.commit();
      prepared.finalize();
    } finally { prepared.dispose(); }
    shaderPreviewModes.set(entity, mode);
    refreshTextureStats();
    setStatus(`当前模型着色预览：${label}`);
  } catch (error) {
    if (generation === loadGeneration) setStatus(`着色预览失败：${String(error)}`, true);
  } finally {
    if (generation === loadGeneration) { editor.enabled = true; editor.refresh(); }
  }
};
const editorHost = {
  read: () => library[activeKey],
  write: writePreset,
  environmentInstance: () => currentInstance,
  resizeEntity: findPreviewModel,
  arrayDragging(active: boolean) {
    arrayDragging = active;
    drag.active = false;
    cameraController.keys.clear();
    cameraController.setInputEnabled(!active && !warmupInProgress);
    canvas.style.cursor = active ? 'grabbing' : 'grab';
  },
  shadowKeys: () => Object.keys(shadowQualityLibrary),
  markersVisible: () => markersVisible,
  modelAssetProperties: (id: string) => binding?.modelAssetProperties(id),
  faceCount: (id: string) => binding?.faceCount(id),
  modelTextureStats: (id: string) => textureStats?.models.get(id),
  materials: () => materialEntries,
  textures: () => textureEntries,
  resourceUvCoverage: (id: string) => uvCoverage.get(id),
  setSelectionEdges: (ids: readonly string[], visible: boolean) => selectionEdges.set(ids, visible),
  modelUvCoverage: (id: string) => id.startsWith('model:') ? uvCoverage.get(id) : undefined,
  setUvCoverageVisible: (visible: boolean) => { uvEnabled = visible; analyzeUvCoverage(); },
  modelMaterials: (id: string) => currentInstance?.models.find(m => `model:${m.definition.id}` === id)?.entity.materialSlots() ?? [],
  shaderPreview: getShaderPreview,
  setShaderPreview,
  setPixelStyle: (id: string, field: keyof PixelStyle, value: number) => {
    const entity = findPreviewModel(id);
    if (!editor.enabled || !entity || shaderPreviewModes.get(entity) !== 'pixel' || !Number.isFinite(value)) return;
    const style = pixelStyle(entity);
    if (field === 'texture' || field === 'grain') style[field] = Math.max(0, Math.min(1, value));
    else style[field] = Math.max(2, Math.min(12, Math.round(value)));
    if (field === 'cell') refreshPixelPreview();
    editor.refresh();
  },
  setOutlineStyle: (id: string, change: Partial<OutlineStyle>) => {
    const entity = findPreviewModel(id);
    if (!editor.enabled || !entity || !environmentShaderPreviews[shaderPreviewModes.get(entity) ?? 'source'].outline) return;
    const style = { ...outlineStyles.get(entity) ?? defaultOutlineStyle, ...change };
    if (!Number.isFinite(style.width) || !/^#[0-9a-f]{6}$/i.test(style.color) || !outlineBrushes.includes(style.brush)) return;
    if ([style.minWidth, style.maxWidth].some(value => value !== undefined && !Number.isFinite(value))) return;
    style.width = Math.max(1, Math.min(outlineWidthLimit, Math.round(style.width)));
    if (style.minWidth !== undefined) style.minWidth = Math.max(0, Math.min(style.width, Math.round(style.minWidth * 2) / 2));
    if (style.maxWidth !== undefined) style.maxWidth = Math.max(style.width, Math.min(pressureWidthLimit, Math.round(style.maxWidth * 2) / 2));
    outlineStyles.set(entity, style);
    refreshOutlinePreview();
    editor.refresh();
  },
  setMarkersVisible: (visible: boolean) => { markersVisible = visible; binding?.setMarkersVisible(visible); editor.refresh(); },
  canMove: (intent: EditorHierarchyDropIntent) => {
    const preset = library[activeKey];
    if (!preset || !editor.enabled) return false;
    try { prepareMove(preset, intent); return true; } catch { return false; }
  },
  move: (intent: EditorHierarchyDropIntent) => {
    const preset = library[activeKey];
    if (!preset || !editor.enabled) return;
    editor.cancel();
    try {
      const next = prepareMove(preset, intent);
      if (next === preset) return;
      pendingSelectionId = intent.sourceIds[0];
      writePreset(next);
    } catch (error) {
      pendingSelectionId = null;
      setStatus(`移动失败：${error instanceof Error ? error.message : String(error)}`, true);
    }
  },
  reparent: (id: string, parentId: string | null) => {
    const preset = library[activeKey];
    if (!preset || !editor.enabled) return;
    editor.cancel();
    try { writePreset(reparentEnvironmentNode(preset, id, parentId)); }
    catch (error) { setStatus(`修改父节点失败：${error instanceof Error ? error.message : String(error)}`, true); throw error; }
  },
  create: (kind: EnvironmentObjectKind, modelPath?: string, parentId: string | null = null) => {
    const preset = library[activeKey];
    if (!preset || !editor.enabled) return;
    try {
      const result = addEnvironmentObject(preset, kind, modelPath, parentId);
      pendingSelectionId = result.selectedId;
      writePreset(result.preset);
    }
    catch (error) { pendingSelectionId = null; setStatus(`添加失败：${error instanceof Error ? error.message : String(error)}`, true); }
  },
  remove: (ids: readonly string[]) => {
    const preset = library[activeKey];
    if (!preset || !editor.enabled) return false;
    editor.cancel();
    try {
      const next = deleteEnvironmentSelection(preset, ids);
      if (next === preset) return false;
      pendingSelectionId = null;
      writePreset(next);
      return true;
    } catch (error) { setStatus(`删除失败：${error instanceof Error ? error.message : String(error)}`, true); return false; }
  },
  paste: (clipboard: EnvironmentObjectClipboard, parentId: string | null, preserveIds: boolean) => {
    const preset = library[activeKey];
    if (!preset || !editor.enabled) return false;
    editor.cancel();
    try {
      const result = pasteEnvironmentSelection(preset, clipboard, parentId, preserveIds);
      if (!result.selectedIds.length) return false;
      pendingSelectionId = result.selectedIds[0];
      writePreset(result.preset);
      return true;
    } catch (error) { pendingSelectionId = null; setStatus(`粘贴失败：${error instanceof Error ? error.message : String(error)}`, true); return false; }
  },
};
const editorView = mountEnvironmentEditor(editor, editorHost);
const canvasContextMenu = (event: MouseEvent) => {
  event.preventDefault();
  if (editor.enabled) void openEnvironmentCreateMenu(event.clientX, event.clientY, editorHost);
};
canvas.addEventListener('contextmenu', canvasContextMenu);


const component: ISceneEnvironmentComponent = {
  id: 'scene-environment-lab-component',
  type: 'scene-environment',
  version: 3,
  enabled: true,
  presetKey: '',
  mapAnchorMode: 'first-tile',
  mapOffset: [0, 0, 0],
  tileSpacing: [8, 8],
  tileSize: [7.5, 0.5, 7.5],
};

const setStatus = (message: string, error = false) => {
  statusElement.textContent = message;
  statusElement.style.color = error ? '#ff9d9d' : '#8db6a5';
};

const fetchPresetLibraries = async (): Promise<{
  library: SceneEnvironmentPresetLibrary;
  shadowQualityLibrary: ShadowQualityPresetLibrary;
  source: string;
  rawLibrary: SceneEnvironmentDeclarations;
}> => {
  const selectData = (payload: unknown) => (payload as Record<string, unknown>).data;
  const [scenePresets, shadowPresets] = await Promise.all([
    loadSceneEnvironmentDeclarations(),
    loadConfig<unknown>('shadowQualityPresets.json', {
      devApiPath: '/api/shadow-quality-presets',
      selectDevPayload: selectData
    })
  ]);
  return {
    rawLibrary: scenePresets,
    library: parseSceneEnvironmentPresetLibrary(scenePresets),
    shadowQualityLibrary: parseShadowQualityPresetLibrary(shadowPresets),
    source: import.meta.env.DEV ? '统一场景目录（同源开发 API）' : '应用内置场景目录'
  };
};

const updatePresetChoices = (selectedKey: string) => {
  presetSelect.replaceChildren(...Object.values(library).map(preset =>
    new Option(`${preset.name} · ${preset.presetKey}`, preset.presetKey)));
  if (library[selectedKey]) presetSelect.value = selectedKey;
  presetMenu.update(new Map(Object.values(library).map(preset => [preset.presetKey, preset.name])), presetSelect.value);
};

const loadByComponentPresetKey = async (
  requestedKey = presetSelect.value,
  { previewChanges = false, reloadSaved = false } = {},
) => {
  if (disposed || (reloadInProgress && !reloadSaved)) return;
  const nextPreset = library[requestedKey];
  if (previewChanges && currentInstance && previewPreset && nextPreset
    && currentInstance.presetKey === requestedKey && isGroundMaterialOnlyChange(previewPreset, nextPreset)) {
    loadAbort?.abort(); ++loadGeneration;
    for (const object of nextPreset.objects) syncGroundObject(currentInstance, object);
    previewPreset = nextPreset;
    loadButton.disabled = false; editor.enabled = true; editor.refresh();
    setStatus('已更新地面材质，其他场景对象保持不变。');
    return;
  }
  if (previewChanges && currentInstance && binding && previewPreset && nextPreset
    && currentInstance.presetKey === requestedKey && isEnvironmentTransformOnlyChange(previewPreset, nextPreset)) {
    // History, inspector and gizmo commits all use the same live nodes. Invalidate
    // pending async work so an older candidate cannot replace this preview later.
    loadAbort?.abort(); ++loadGeneration;
    editor.cancel();
    binding.adapter.sync?.('scene');
    previewPreset = nextPreset;
    loadButton.disabled = false; editor.enabled = true; editor.refresh();
    setStatus('已通过变换增量预览；复用现有模型、材质和阴影。草稿尚未保存。');
    return;
  }
  if (previewChanges && currentInstance?.replaceArrayModel && binding && previewPreset && nextPreset
    && currentInstance.presetKey === requestedKey) {
    const model = singleArrayResize(previewPreset, nextPreset);
    if (model) {
      loadAbort?.abort();
      const abort = loadAbort = new AbortController();
      const generation = ++loadGeneration;
      editor.cancel(); editor.enabled = false; loadButton.disabled = true; editor.refresh();
      try {
        await currentInstance.replaceArrayModel(model, abort.signal, async (old, candidate) => {
          const mode = shaderPreviewModes.get(old);
          if (!mode || mode === 'source') return;
          const { shading } = environmentShaderPreviews[mode];
          pixelStyles.set(candidate, pixelStyle(old));
          outlineStyles.set(candidate, outlineStyles.get(old) ?? defaultOutlineStyle);
          if (shading !== 'source') {
            const edit = await candidate.prepareMaterialBindings(model.materialOverrides, abort.signal, createPreviewShading(shading, pixelStyle(candidate)));
            try { abort.signal.throwIfAborted(); edit.commit(); edit.finalize(); } finally { edit.dispose(); }
          }
          shaderPreviewModes.set(candidate, mode);
        });
        if (disposed || generation !== loadGeneration) return;
        previewPreset = nextPreset;
        binding.refreshModel(model.id);
        refreshFaceStats(currentInstance);
        refreshTextureStats();
        setStatus('已更新「' + model.name + '」的尺寸，其他场景节点保持不变。草稿尚未保存。');
      } catch (error) {
        if (generation === loadGeneration) setStatus('尺寸更新失败：' + String(error), true);
      } finally {
        if (!disposed && generation === loadGeneration) { loadButton.disabled = false; editor.enabled = true; editor.refresh(); }
      }
      return;
    }
  }
  const selectedId = pendingSelectionId ?? (requestedKey === activeKey ? editor.selectedId : null);
  const selectedIds = pendingSelectionId ? [pendingSelectionId] : requestedKey === activeKey ? editorView.selection.ids : [];
  pendingSelectionId = null;
  editor.cancel(); editor.enabled = false; editor.refresh();
  loadAbort?.abort(); loadAbort = new AbortController();
  const generation = ++loadGeneration;
  let reloaded: Awaited<ReturnType<typeof fetchPresetLibraries>> | undefined;
  let nextRawLibrary = rawLibrary;
  let nextLibrary = library;
  if (reloadSaved) {
    setStatus(`正在重新读取场景“${requestedKey}”的预设……`);
    try {
      reloaded = await fetchPresetLibraries();
      if (disposed || generation !== loadGeneration) return;
      if (!reloaded.library[requestedKey]) throw new Error(`预设“${requestedKey}”已从目录移除`);
      // Keep edits in other scenes, even when their shared base has changed on disk.
      const otherDrafts = Object.entries(rawLibrary).filter(([key, declaration]) =>
        key !== requestedKey && JSON.stringify(declaration) !== JSON.stringify(savedDeclarations[key]));
      nextRawLibrary = otherDrafts.length ? { ...reloaded.rawLibrary, ...Object.fromEntries(otherDrafts) } : reloaded.rawLibrary;
      nextLibrary = otherDrafts.length ? parseSceneEnvironmentPresetLibrary(nextRawLibrary) : reloaded.library;
    } catch (error) {
      if (!disposed && generation === loadGeneration) setStatus(`重新读取预设失败，当前场景已保留：${String(error)}`, true);
      return;
    }
  } else {
    component.presetKey = requestedKey;
    activeKey = requestedKey;
    editor.refresh();
    componentJson.textContent = JSON.stringify(component, null, 2);
  }
  const preset = nextLibrary[requestedKey];
  if (!preset) {
    editor.enabled = true; editor.refresh();
    setStatus(`找不到 presetKey：${component.presetKey}`, true);
    return;
  }
  loadButton.disabled = true;
  if (!reloadSaved && currentInstance && previewPreset && currentInstance.presetKey === requestedKey) {
    try {
      if (await updateSceneModelMaterials(currentInstance, previewPreset, preset, loadAbort.signal)) {
        if (generation !== loadGeneration) return;
        previewPreset = preset; refreshTextureStats(); loadButton.disabled = false; editor.enabled = true; editor.refresh();
        setStatus('已通过材质增量预览；模型、动画与场景保持原实例'); return;
      }
    } catch (error) {
      if (generation === loadGeneration) { loadButton.disabled = false; editor.enabled = true; editor.refresh(); setStatus(`材质更新失败，保留旧效果：${String(error)}`, true); }
      return;
    }
  }
  setStatus(`正在加载场景“${requestedKey}”及 ${preset.models.length} 个本地模型……`);
  if (generation !== loadGeneration) return;
  let nextInstance: SceneEnvironmentInstance;
  const loadSignal = loadAbort.signal;
  try {
    nextInstance = await createSceneEnvironmentAsync(scene, preset, {
      staged: true,
      signal: loadAbort.signal,
      shadowQualityPresets: reloaded?.shadowQualityLibrary ?? shadowQualityLibrary,
      cascadedShadowDebug: csmDebugToggle.checked,
    });
  } catch (error) {
    if (generation === loadGeneration) setStatus(`加载失败：${error instanceof Error ? error.message : String(error)}`, true);
    return;
  } finally {
    if (!reloadSaved && generation === loadGeneration) { loadButton.disabled = false; editor.enabled = true; editor.refresh(); }
  }
  if (disposed || generation !== loadGeneration) {
    nextInstance.dispose();
    return;
  }
  if (reloaded) {
    if (JSON.stringify(rawLibrary) !== JSON.stringify(nextRawLibrary) || savedSnapshot !== JSON.stringify(reloaded.rawLibrary)) {
      history.reset(nextRawLibrary);
    }
    rawLibrary = nextRawLibrary;
    library = nextLibrary;
    resolvedHistory.set(rawLibrary, library);
    shadowQualityLibrary = reloaded.shadowQualityLibrary;
    savedDeclarations = reloaded.rawLibrary;
    savedSnapshot = JSON.stringify(savedDeclarations);
    activeKey = component.presetKey = requestedKey;
    updatePresetChoices(requestedKey);
    componentJson.textContent = JSON.stringify(component, null, 2);
  }
  editor.select(null); binding?.dispose(); binding = null;
  clearModelPreviewLayers();
  if (currentInstance?.presetKey !== preset.presetKey && (previewPreset?.previewCamera || preset.previewCamera)) {
    applyPresetView(preset.previewCamera);
  }
  currentInstance?.dispose();
  currentInstance = nextInstance;
  presetMenu.loaded(nextInstance.presetKey);
  previewPreset = preset;
  nextInstance.root.setEnabled(true);
  scene.clearColor = Color4.FromHexString(preset.clearColor);
  const key = nextInstance.presetKey;
  binding = createEnvironmentAdapter(nextInstance, {
    read: () => library[key], write: writePreset,
    undo: () => history.undo(), redo: () => history.redo(),
  });
  binding.setMarkersVisible(markersVisible);
  refreshTextureStats();
  refreshFaceStats(nextInstance);
  editor.refresh();
  editor.select(selectedId);
  editorView.selection.replace(selectedIds);
  currentSceneKeyInput.value = currentInstance.presetKey;
  const referencedShadowPresets = Object.fromEntries(preset.lights.flatMap((light) => {
    if (!('shadow' in light) || !light.shadow) return [];
    const shadowPreset = shadowQualityLibrary[light.shadow.qualityPresetKey];
    return shadowPreset ? [[shadowPreset.presetKey, shadowPreset]] : [];
  }));
  presetJson.textContent = JSON.stringify({ scene: preset, shadowQualityPresets: referencedShadowPresets }, null, 2);
  const enabledShadowSettings = preset.lights.flatMap((light) => {
    if (!('shadow' in light) || !light.shadow) return [];
    const settings = resolveShadowQuality(light.shadow, shadowQualityLibrary);
    return settings.enabled ? [settings] : [];
  });
  const generatorLabels = enabledShadowSettings.map((settings) => (
    settings.generator.type === 'cascaded'
      ? `CSM ${settings.generator.cascadeCount ?? 4} 级联`
      : '标准阴影'
  ));
  const hasCascadedShadow = enabledShadowSettings.some((settings) => settings.generator.type === 'cascaded');
  csmDebugHint.textContent = hasCascadedShadow
    ? `当前场景包含 CSM；级联着色调试${csmDebugToggle.checked ? '已开启' : '未开启'}。`
    : '当前场景使用标准阴影，级联 Debug 不会产生效果。';
  if (preset.renderWarmup?.enabled) {
    const mask = document.createElement('div');
    Object.assign(mask.style, { position: 'fixed', inset: '0', zIndex: '10000', background: '#091118',
      display: 'grid', placeItems: 'center', color: '#d6e9e0' });
    mask.textContent = '正在准备完整场景……'; document.body.append(mask);
    const inputEnabled = cameraController.inputEnabled;
    warmupInProgress = true; editor.enabled = false; loadButton.disabled = true;
    cameraController.setInputEnabled(false); drag.active = false;
    try {
      await warmupSceneRendering(scene, preset.renderWarmup, { signal: loadSignal,
        onProgress: message => { mask.textContent = message; setStatus(message); } });
    } catch (error) {
      if (!disposed && generation === loadGeneration) setStatus(`场景预热失败：${String(error)}`, true);
      return;
    } finally {
      mask.remove(); warmupInProgress = false;
      if (!disposed && generation === loadGeneration) {
        cameraController.setInputEnabled(inputEnabled);
        if (!reloadSaved) { editor.enabled = true; loadButton.disabled = false; editor.refresh(); }
      }
    }
    if (disposed || generation !== loadGeneration) return;
  }
  setStatus(`已通过 presetKey “${component.presetKey}” 创建 ${preset.objects.length} 个几何体、${currentInstance.models.length} 个本地模型和 ${preset.lights.length} 个光源，其中 ${enabledShadowSettings.length} 个启用阴影（${generatorLabels.join('、')}）${hasCascadedShadow && csmDebugToggle.checked ? '；级联 Debug 已开启' : ''}。${reloadSaved ? ' 已重新读取预设。' : ''}`);
};

const saveButton = requireElement('#save-preset', HTMLButtonElement);
saveButton.addEventListener('click', () => { void (async () => {
  editor.commit();
  if (!editor.enabled || JSON.stringify(previewPreset) !== JSON.stringify(library[activeKey])) { setStatus('请先完成成功的预览再保存；失败的修改可撤销。', true); return; }
  parseSceneEnvironmentPresetLibrary(library);
  const key = activeKey;
  if (!rawLibrary[key]) return;
  const declaration = structuredClone(rawLibrary[key]);
  saveButton.disabled = true;
  try {
    const baseline = parseSceneEnvironmentPresetLibrary(savedDeclarations)[key];
    if (!await history.saveScene(library[key], baseline, declaration)) return;
    savedDeclarations = { ...savedDeclarations, [key]: declaration };
    savedSnapshot = JSON.stringify(savedDeclarations);
    setStatus(`已保存到 config/sceneEnvironmentPresets/${key}.json；刷新页面后恢复。其他场景未写入。`);
  } catch (error) { setStatus(String(error), true); }
  finally { saveButton.disabled = false; }
})(); });
const beforeUnload = (event: BeforeUnloadEvent) => {
  if (JSON.stringify(rawLibrary) !== savedSnapshot) { event.preventDefault(); event.returnValue = ''; }
};
window.addEventListener('beforeunload', beforeUnload);
const historyKey = (event: KeyboardEvent) => {
  if (isTypingTarget(event.target) || !(event.ctrlKey || event.metaKey)) return;
  if (event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) editor.redo(); else editor.undo(); }
  else if (event.key.toLowerCase() === 'y') { event.preventDefault(); editor.redo(); }
};
window.addEventListener('keydown', historyKey);
loadButton.addEventListener('click', () => { void loadByComponentPresetKey(); });
reloadPresetButton.addEventListener('click', () => { void (async () => {
  const key = currentInstance?.presetKey ?? presetSelect.value;
  if (!key || !editor.enabled || loadButton.disabled || saveButton.disabled) return;
  if (!Object.hasOwn(savedDeclarations, key)) { setStatus('新场景尚未保存，请先保存预设。', true); return; }
  const hasDraft = editor.editing || JSON.stringify(rawLibrary[key]) !== JSON.stringify(savedDeclarations[key]);
  if (hasDraft && !window.confirm('重新加载会丢弃当前场景未保存的修改。继续吗？')) return;
  reloadInProgress = true;
  reloadPresetButton.disabled = loadButton.disabled = presetTrigger.disabled = presetStar.disabled = presetSelect.disabled = csmDebugToggle.disabled = true;
  try {
    await loadByComponentPresetKey(key, { reloadSaved: true });
  } finally {
    reloadInProgress = false;
    if (!disposed) {
      reloadPresetButton.disabled = loadButton.disabled = presetTrigger.disabled = presetStar.disabled = presetSelect.disabled = csmDebugToggle.disabled = false;
      editor.enabled = true; editor.refresh();
    }
  }
})(); });
currentSceneKeyInput.addEventListener('click', () => currentSceneKeyInput.select());
function bindCopy(button: HTMLButtonElement, source: HTMLInputElement | HTMLPreElement) {
  const label = button.textContent;
  let timer: number | undefined;
  button.addEventListener('click', async () => {
    const value = source instanceof HTMLInputElement ? source.value : source.textContent;
    if (!value) return;
    let copied = false;
    try {
      await navigator.clipboard.writeText(value);
      copied = true;
    } catch {
      if (source instanceof HTMLInputElement) source.select();
      else window.getSelection()?.selectAllChildren(source);
      try { copied = document.execCommand('copy'); } catch { /* Leave text selected for manual copy. */ }
    }
    button.textContent = copied ? '已复制' : '请按 Ctrl+C';
    window.clearTimeout(timer);
    timer = window.setTimeout(() => { button.textContent = label; }, 1500);
  });
}
bindCopy(copySceneKeyButton, currentSceneKeyInput);
document.querySelectorAll<HTMLButtonElement>('[data-copy-json]').forEach(button => {
  bindCopy(button, requireElement('#' + button.dataset.copyJson, HTMLPreElement));
});
csmDebugToggle.addEventListener('change', () => { void loadByComponentPresetKey(activeKey); });
presetSelect.addEventListener('change', () => {
  presetMenu.select(presetSelect.value);
  component.presetKey = presetSelect.value;
  componentJson.textContent = JSON.stringify(component, null, 2);
});

void fetchPresetLibraries().then((result) => {
  if (disposed) return;
  library = result.library; rawLibrary = result.rawLibrary; history.value = rawLibrary; savedDeclarations = structuredClone(rawLibrary); savedSnapshot = JSON.stringify(rawLibrary);
  resolvedHistory.set(rawLibrary, library);
  shadowQualityLibrary = result.shadowQualityLibrary;
  const modelTestPresetKey = library['local-model-loading-test']
    ? 'local-model-loading-test'
    : Object.values(library).find((preset) => preset.models.length > 0)?.presetKey;
  const requestedPreset = new URLSearchParams(location.search).get('preset');
  updatePresetChoices(requestedPreset && library[requestedPreset] ? requestedPreset : modelTestPresetKey ?? '');
  if (Object.keys(library).length === 0) {
    setStatus('配置中没有场景预设。', true);
    return;
  }
  void loadByComponentPresetKey().then(() => {
    reloadPresetButton.disabled = false;
    setStatus(`${statusElement.textContent} 来源：${result.source}`);
  });
}).catch((error: unknown) => setStatus(`加载失败：${error instanceof Error ? error.message : String(error)}`, true));

engine.runRenderLoop(() => {
  if (warmupInProgress) return;
  if (!arrayDragging && !editor.editing) cameraController.update(engine.getDeltaTime() / 1000);
  cameraPanel.updateStatus();
  scene.render();
});

let disposed = false;
const dispose = () => {
  if (disposed) return;
  disposed = true; loadGeneration++; loadAbort?.abort();
  presetMenu.dispose();
  selectionEdges.dispose();
  clearModelPreviewLayers();
  releaseTexturePreviews(textureEntries);
  uvWorker?.terminate(); uvWorker = undefined;
  editor.dispose(); binding?.dispose(); editorView.dispose();
  canvas.removeEventListener('pointerdown', pointerDown);
  canvas.removeEventListener('pointermove', pointerMove);
  canvas.removeEventListener('pointerup', pointerEnd);
  canvas.removeEventListener('pointercancel', pointerEnd);
  canvas.removeEventListener('wheel', wheel);
  canvas.removeEventListener('contextmenu', canvasContextMenu);
  document.removeEventListener('mousemove', lockedPointerMove);
  document.removeEventListener('pointerlockchange', pointerLockChange);
  window.removeEventListener('beforeunload', beforeUnload);
  window.removeEventListener('keydown', historyKey);
  window.removeEventListener('keydown', keyDown);
  window.removeEventListener('keyup', keyUp);
  window.removeEventListener('resize', resize);
  currentInstance?.dispose();
  cameraPanel.dispose();
  toolbarResizeObserver.disconnect();
  cameraController.dispose();
  scene.dispose();
  engine.dispose();
};
window.addEventListener('pagehide', dispose, { once: true });
if (import.meta.hot) import.meta.hot.dispose(dispose);
