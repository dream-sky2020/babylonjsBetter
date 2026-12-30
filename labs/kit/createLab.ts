import { SystemRunner, SystemTaskFailure } from '@/core/system-runtime/SystemRunner';
import { ArcRotateCamera, Engine, Scene, Vector3 } from '@babylonjs/core';
import {
  LabExecutionMonitor,
  createLabExecutionPlanPanel,
  resolveLabExecutionPlan,
  type LabExecutionPlan,
  type LabExecutionPlanEntry,
} from './execution-plan';
import { createLabState, createLabStatePanel } from './lab-state';
import { LabMemoryRegistry } from './shared-memory';
import { createLabMemoryPanel } from './shared-memory/labMemoryPanel';
import { createLabCommunicationPanel } from './labCommunicationPanel';
import { LabCommunication } from './labCommunication';
import { createLabCommunicationLogPanel } from './labCommunicationLogPanel';
import { LabServiceRegistry } from './labServiceRegistry';
import type { CreateLabOptions, LabContext, LabHost, LabModuleLifecycle } from './labKit.types';
import { LabUi } from './labUi';
import { LabFrameClock } from './labFrameClock';
import { LabViewportManager } from './labViewportManager';
import { mountLabViewportScreenshot } from './labViewportScreenshot';
import {
  LabKeyboardRouter,
  createLabKeyboardDebugPanel,
  labKeyboardConflictDetectedEvent,
  labKeyboardConsumerSettingsChangedEvent,
  labKeyboardGlobalEnabledChangedEvent,
} from './keyboard';
import { LabActionDispatcher } from './actions/LabActionDispatcher';
import { createLabActionPanel } from './actions/labActionPanel';
import { createLabCameraSystem } from './camera';
import { LabPerformance, profileSystemTask } from './performance/LabPerformance';
import { createLabPerformancePanel } from './performance/labPerformancePanel';
import { createLabServiceDiagnosticsPanel } from './service-diagnostics/labServiceDiagnosticsPanel';
import type { SystemTask } from '@/core/system-runtime/SystemRunner';
import { LabWorkbench } from './workbench/LabWorkbench';
import { LabObjects } from './objects/LabObjects';
import { mountLabObjectTree } from './objects/LabObjectTree';
import { LabObjectEditor } from './objects/LabObjectEditor';
import { mountLabObjectEditorPanel } from './objects/LabObjectEditorPanel';
import { LabConfig } from './config/LabConfig';
import { loadLabConfig } from './config/labConfigTransport';
import { mountLabConfigToolbar } from './config/labConfigToolbar';

type ActiveModule = {
  readonly entry: LabExecutionPlanEntry;
  readonly communication: ReturnType<LabCommunication['scope']>;
  readonly lifecycle: LabModuleLifecycle;
};

type KeyboardSettingsState = {
  globalEnabled: boolean;
  consumers: Record<string, { enabled: boolean; priority: number; intercept: boolean; preventDefault: boolean }>;
};

const collectDependencyIds = (
  moduleId: string,
  plan: LabExecutionPlan,
  result = new Set<string>(),
): ReadonlySet<string> => {
  const entry = plan.entries.find((candidate) => candidate.moduleId === moduleId);
  if (!entry) return result;
  entry.dependencies.forEach((dependencyId) => {
    if (result.has(dependencyId)) return;
    result.add(dependencyId);
    collectDependencyIds(dependencyId, plan, result);
  });
  return result;
};

const findDependencyPath = (
  targetModuleId: string,
  requestedModuleIds: readonly string[],
  plan: LabExecutionPlan,
): readonly string[] => {
  const byId = new Map(plan.entries.map((entry) => [entry.moduleId, entry]));
  const visit = (current: string, path: readonly string[]): readonly string[] | null => {
    if (current === targetModuleId) return [...path, current];
    const entry = byId.get(current);
    if (!entry) return null;
    for (const dependency of entry.dependencies) {
      const found = visit(dependency, [...path, current]);
      if (found) return found;
    }
    return null;
  };
  for (const requested of requestedModuleIds) {
    const found = visit(requested, []);
    if (found) return found;
  }
  return [targetModuleId];
};

const moduleFailure = (
  entry: LabExecutionPlanEntry,
  phase: 'setup' | 'start',
  error: unknown,
  requestedModuleIds: readonly string[],
  plan: LabExecutionPlan,
): Error => {
  const message = error instanceof Error ? error.message : String(error);
  const dependencyPath = findDependencyPath(entry.moduleId, requestedModuleIds, plan).join(' → ');
  return new Error(
    `Lab 模块“${entry.moduleId}”在 ${phase} 阶段失败：${message}\n依赖链：${dependencyPath}`,
    { cause: error },
  );
};

const normalizeLifecycle = (
  result: Awaited<ReturnType<LabExecutionPlanEntry['module']['setup']>>,
): LabModuleLifecycle => {
  if (typeof result === 'function') return { dispose: result };
  return result ?? {};
};

export const createLab = async (options: CreateLabOptions): Promise<LabHost> => {
  // 在创建 Engine 和注册任何资源之前完成依赖图校验。
  const executionPlan = resolveLabExecutionPlan(options.modules, options.catalog);
  let configuration: LabConfig | undefined;
  let configRevision: string | null = null;
  if (options.labId) {
    try {
      const loaded = options.configDocument ? { document: options.configDocument, revision: null } : await loadLabConfig(options.labId);
      if (loaded.document.labId !== options.labId) throw new Error('Lab ID 与配置不匹配。');
      configuration = new LabConfig(loaded.document); configRevision = loaded.revision;
    } catch (error) {
      const message = document.createElement('p'); message.textContent = `Lab 配置加载失败：${error instanceof Error ? error.message : String(error)}`;
      const retry = document.createElement('button'); retry.textContent = '重新加载'; retry.onclick = () => location.reload();
      options.root.replaceChildren(message, retry);
      throw error;
    }
  }
  const executionMonitor = new LabExecutionMonitor(executionPlan);

  options.root.className = 'lab-host';
  const workbench = new LabWorkbench(options.root, options.title, options.description, options.initialWorkspace);
  const { stage, canvas, panels, status } = workbench;
  const home = document.createElement('a');
  home.className = 'lab-home-link';
  home.href = '../../../index.html';
  home.textContent = '返回工具入口';
  workbench.header.insertBefore(home, workbench.header.querySelector('[data-lab-toggle="objects"]'));
  const screenshot = document.createElement('button');
  screenshot.type = 'button';
  screenshot.textContent = '截图';
  screenshot.title = '下载当前游戏画布的 PNG';
  screenshot.dataset.labScreenshot = '';
  screenshot.disabled = true;
  home.after(screenshot);

  const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
  const frameClock = new LabFrameClock();
  const resetFrameClock = () => { frameClock.reset(); performanceStats.resetFrameTiming(); };
  document.addEventListener('visibilitychange', resetFrameClock);
  window.addEventListener('pagehide', resetFrameClock);
  window.addEventListener('pageshow', resetFrameClock);
  const disposeFrameClock = () => {
    document.removeEventListener('visibilitychange', resetFrameClock);
    window.removeEventListener('pagehide', resetFrameClock);
    window.removeEventListener('pageshow', resetFrameClock);
  };
  const scene = new Scene(engine);
  const camera = new ArcRotateCamera('composableLabCamera', -Math.PI / 4, 1.08, 105, Vector3.Zero(), scene);
  camera.lowerRadiusLimit = 3;
  camera.upperRadiusLimit = 500;
  camera.wheelPrecision = 8;
  const performanceStats = new LabPerformance(executionPlan.entries.map(entry => entry.moduleId));
  const communication = new LabCommunication({ measure: (id, kind, callback) => performanceStats.measure(id, kind, callback) });
  const hostCommunication = communication.scope('lab:host');
  const keyboardSettings: KeyboardSettingsState = { globalEnabled: true, consumers: {} };
  let markKeyboardSettingsChanged = (): void => {};
  const keyboard = new LabKeyboardRouter(window, {
    onGlobalEnabledChanged: (enabled) => {
      keyboardSettings.globalEnabled = enabled;
      markKeyboardSettingsChanged();
      void hostCommunication.publish(labKeyboardGlobalEnabledChangedEvent, { enabled });
    },
    onSettingsChanged: (consumer) => {
      keyboardSettings.consumers[consumer.id] = {
        enabled: consumer.enabled,
        priority: consumer.priority,
        intercept: consumer.intercept,
        preventDefault: consumer.preventDefault,
      };
      markKeyboardSettingsChanged();
      void hostCommunication.publish(labKeyboardConsumerSettingsChangedEvent, { consumer });
    },
    onConflictChanged: (code, consumerIds) => {
      void hostCommunication.publish(labKeyboardConflictDetectedEvent, { code, consumerIds });
    },
  });
  const runner = new SystemRunner();
  const registerTask = (owner: string, task: SystemTask) => runner.register(owner, profileSystemTask(performanceStats, owner, task));
  const services = new LabServiceRegistry();
  const memory = new LabMemoryRegistry();
  const sourceKey = 'lab:source-viewer:' + (options.labId ?? options.title);
  let viewer: HTMLDialogElement | undefined;
  let loadingSource = false;
  let sourcesDisposed = false;
  const openSource = import.meta.env.DEV ? async (id: string) => {
    if (loadingSource || viewer?.open || sourcesDisposed) return;
    loadingSource = true;
    try {
      const { showSources } = await import('./sources/showSources');
      if (sourcesDisposed) return;
      viewer = showSources(executionPlan.entries, id, sourceKey);
      const lock = keyboard.acquireLock({ ownerId: 'lab:sources', label: '系统源码' });
      viewer.addEventListener('close', () => lock.release(), { once: true });
    } catch (error) {
      ui.setStatus('无法打开源码：' + String(error), true);
    } finally {
      loadingSource = false;
    }
  } : undefined;
  function disposeSources() {
    sourcesDisposed = true;
    viewer?.close();
  }
  const ui = new LabUi(panels, status, { diagnostics: workbench.diagnostics, header: workbench.header,
    openSource,
    lockSettingsInput: () => { const lock = keyboard.acquireLock({ ownerId: 'lab:settings', label: '管理需要记住的设置' }); return () => lock.release(); },
    reveal: category => category === 'diagnostics' ? workbench.showDiagnostics() : workbench.showModules() });
  if (openSource && executionPlan.entries.length) {
    const source = document.createElement('button');
    source.type = 'button';
    source.textContent = '系统源码';
    source.onclick = () => openSource(executionPlan.entries[0].moduleId);
    ui.addHeaderAction(source);
  }
  if (configuration) ui.useConfig(configuration);
  const labName = options.labId ?? (options.title.replace(/[<>:"/\\|?*]/g, '-').trim() || 'lab');
  const disposeViewportScreenshot = mountLabViewportScreenshot(screenshot, stage, labName, (message, error) => ui.setStatus(message, error));
  let disposeConfigToolbar = () => {};
  const objects = new LabObjects(error => ui.setStatus(error instanceof Error ? error.message : String(error), true));
  const disposeExecutionPlanPanel = createLabExecutionPlanPanel(ui, executionMonitor, runner, services, communication);
  const disposeCommunicationLogPanel = createLabCommunicationLogPanel(ui, communication.journal);
  let checkpointLoading = false;
  const labState = createLabState({
    labId: options.labId,
    canWait: () => !runner.isPaused && !document.hidden,
    begin(operation) {
      const lock = keyboard.acquireLock({ ownerId: 'lab:checkpoint', label: operation === 'load' ? '正在读档' : '正在保存检查点' });
      const wasInert = options.root.inert;
      if (operation === 'load') {
        checkpointLoading = true;
        options.root.inert = true;
      }
      return () => {
        lock.release();
        if (operation === 'load') {
          checkpointLoading = false;
          options.root.inert = wasInert;
        }
      };
    },
  });
  const keyboardStateRegistration = labState.registerReference<KeyboardSettingsState, KeyboardSettingsState>({
    moduleId: 'lab:host',
    key: 'keyboard-settings',
    version: 1,
    value: keyboardSettings,
    inspect: (value) => structuredClone(value),
    save: {
      serialize: (value) => structuredClone(value),
      validate: (saved) => {
        if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('Keyboard Settings 存档无效。');
        const source = saved as Record<string, unknown>;
        if (typeof source.globalEnabled !== 'boolean' || !source.consumers || typeof source.consumers !== 'object' || Array.isArray(source.consumers)) {
          throw new Error('Keyboard Settings 存档字段无效。');
        }
        const consumers: KeyboardSettingsState['consumers'] = {};
        Object.entries(source.consumers as Record<string, unknown>).forEach(([id, raw]) => {
          if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`Keyboard 消费者“${id}”设置无效。`);
          const value = raw as Record<string, unknown>;
          if (typeof value.enabled !== 'boolean' || typeof value.priority !== 'number' || !Number.isFinite(value.priority)
            || typeof value.intercept !== 'boolean' || typeof value.preventDefault !== 'boolean') {
            throw new Error(`Keyboard 消费者“${id}”设置字段无效。`);
          }
          consumers[id] = { enabled: value.enabled, priority: value.priority, intercept: value.intercept, preventDefault: value.preventDefault };
        });
        return { globalEnabled: source.globalEnabled, consumers };
      },
      restore: (current, saved) => {
        current.globalEnabled = saved.globalEnabled;
        current.consumers = structuredClone(saved.consumers);
        keyboard.setGlobalEnabled(saved.globalEnabled);
        keyboard.getConsumers().forEach((consumer) => {
          const restored = saved.consumers[consumer.id];
          if (restored) keyboard.configureConsumer(consumer.id, restored);
        });
      },
    },
  });
  markKeyboardSettingsChanged = keyboardStateRegistration.markChanged;
  const labStatePanel = createLabStatePanel(ui, labState);
  let disposeSaveDirectory = () => {};
  const disposeKeyboardPanel = createLabKeyboardDebugPanel(ui, keyboard);
  const actions = new LabActionDispatcher(keyboard);
  const disposeActionPanel = createLabActionPanel(ui, actions);
  const cameraSystem = createLabCameraSystem(stage, ui, camera, keyboard, options.initialCamera, options.cameraPresets);
  let objectEditor: LabObjectEditor | undefined;
  let viewportInputEnabled = true, editingInput = false;
  const syncCameraInput = () => cameraSystem.setInputEnabled(viewportInputEnabled && !editingInput);
  const viewport = new LabViewportManager(stage, canvas, { setInputEnabled(enabled) {
    viewportInputEnabled = enabled;
    if (!enabled) objectEditor?.editor.cancel();
    syncCameraInput();
  } }, () => engine.resize());
  workbench.connectResize(() => engine.resize());
  let disposeTransforms: (() => void) | undefined;
  if (options.objectTransforms !== false) {
    const editor = new LabObjectEditor(scene, objects, keyboard, { isInputPaused: () => viewport.isBabylonInputPaused,
      cameraInput(suspended) { editingInput = suspended; syncCameraInput(); }, report: (message, error) => ui.setStatus(message, error) });
    objectEditor = editor;
    const panel = ui.addPanel('object-transform', '对象变换', { category: 'modules', defaultCollapsed: options.initialWorkspace?.objectsOpen === false });
    const unmount = mountLabObjectEditorPanel(panel.content, editor);
    disposeTransforms = () => { unmount(); editor.dispose(); panel.root.remove(); };
  }
  const disposeObjectTree = mountLabObjectTree(workbench.objects, objects, scene, cameraSystem.controller, keyboard, () => viewport.isBabylonInputPaused, objectEditor);
  const disposeMemoryPanel = createLabMemoryPanel(ui, viewport, memory, executionPlan.entries.map(entry => entry.module));
  const disposeServiceDiagnostics = createLabServiceDiagnosticsPanel(ui, viewport, services, executionPlan.entries.map(entry => entry.module));
  const disposeCommunicationPanel = createLabCommunicationPanel(ui, viewport, communication);
  const disposePerformancePanel = createLabPerformancePanel(ui, viewport, performanceStats);
  const badgeText = options.badge;
  if (badgeText?.trim()) {
    const badge = document.createElement('div');
    badge.className = 'lab-badge';
    badge.textContent = badgeText;
    stage.append(badge);
  }
  const allModuleIds = new Set(executionPlan.entries.map(({ moduleId }) => moduleId));
  const context: LabContext = {
    config: configuration,
    objects: objects.scope('lab:host'),
    memory: memory.scope('lab:host'),
    scheduler: { get isPaused() { return runner.isPaused || checkpointLoading; }, register: task => registerTask('lab:host', task) },
    labState,
    engine,
    scene,
    camera,
    cameraController: cameraSystem.controller,
    canvas,
    viewport,
    keyboard,
    actions,
    communication: hostCommunication,
    communicationJournal: communication.journal,
    services: services.scope('lab:host', allModuleIds),
    ui,
  };
  const activeModules: ActiveModule[] = [];

  const disposeModules = (): readonly unknown[] => {
    services.setPhase('dispose');
    const errors: unknown[] = [];
    [...activeModules].reverse().forEach(({ entry, communication: moduleCommunication, lifecycle }) => {
      executionMonitor.beginDispose(entry.moduleId);
      let failed = false;
      try {
        performanceStats.measure(entry.moduleId, 'dispose', () => lifecycle.dispose?.());
      } catch (error) {
        failed = true;
        errors.push(error);
        executionMonitor.fail(entry.moduleId, error);
      } finally {
        runner.removeOwner(entry.moduleId);
        services.removeOwner(entry.moduleId);
        memory.removeModule(entry.moduleId);
        objects.removeOwner(entry.moduleId);
        moduleCommunication.dispose();
        if (!failed) executionMonitor.completeDispose(entry.moduleId);
      }
    });
    activeModules.length = 0;
    return errors;
  };

  try {
    services.setPhase('setup');
    for (const entry of executionPlan.entries) {
      const moduleCommunication = communication.scope(entry.moduleId);
      executionMonitor.beginSetup(entry.moduleId);
      try {
        for (const event of entry.module.events ?? []) moduleCommunication.declareEvent(event.definition, { publishes: event.publishes });
        const result = await performanceStats.measure(entry.moduleId, 'setup', () => entry.module.setup({
          ...context,
          memory: memory.scope(entry.moduleId),
          objects: objects.scope(entry.moduleId),
          ui: ui.scope(entry.module),
          scheduler: { get isPaused() { return runner.isPaused || checkpointLoading; }, register: task => registerTask(entry.moduleId, task) },
          communication: moduleCommunication,
          services: services.scope(entry.moduleId, entry.module.manifest
            ? new Set(entry.dependencies) : collectDependencyIds(entry.moduleId, executionPlan)),
        }));
        activeModules.push({ entry, communication: moduleCommunication, lifecycle: normalizeLifecycle(result) });
        executionMonitor.completeSetup(entry.moduleId);
      } catch (error) {
        executionMonitor.fail(entry.moduleId, error);
        runner.removeOwner(entry.moduleId);
        services.removeOwner(entry.moduleId);
        memory.removeModule(entry.moduleId);
        objects.removeOwner(entry.moduleId);
        moduleCommunication.dispose();
        throw moduleFailure(entry, 'setup', error, options.modules, executionPlan);
      }
    }

    services.setPhase('restore');
    if (options.initialState !== undefined) await labState.restore(options.initialState);
    if (configuration) ui.restoreConfig();
    else ui.restoreRememberedSettings();

    services.setPhase('start');
    for (const active of activeModules) {
      executionMonitor.beginStart(active.entry.moduleId);
      try {
        if (active.lifecycle.start) await performanceStats.measure(active.entry.moduleId, 'start', () => active.lifecycle.start!());
        executionMonitor.completeStart(active.entry.moduleId);
      } catch (error) {
        executionMonitor.fail(active.entry.moduleId, error);
        throw moduleFailure(active.entry, 'start', error, options.modules, executionPlan);
      }
    }

    if (configuration) {
      ui.captureConfig(); configuration.acceptInitial();
      disposeConfigToolbar = mountLabConfigToolbar(workbench.header, configuration, configRevision, () => ui.validateConfig(), () => ui.importRememberedConfig());
    }
    services.setPhase('ready');
    if (options.labId) {
      const mount = options.mountSaveDirectory ?? (await import('../modules/shared/lab-save/labSaveDirectoryPanel')).mountLabSaveDirectory;
      disposeSaveDirectory = mount(labStatePanel.directoryControls, context);
    } else {
      labStatePanel.directoryControls.style.display = 'none';
    }
    let renderedWidth = 0;
    let renderedHeight = 0;
    screenshot.onclick = () => {
      if (viewport.isBabylonRenderingPaused || !canvas.width || !canvas.height
        || canvas.width !== renderedWidth || canvas.height !== renderedHeight) {
        ui.setStatus('当前没有可截图的游戏画面。', true);
        return;
      }
      const filename = `${labName}-${canvas.width}x${canvas.height}-${new Date().toISOString().replaceAll(':', '-')}.png`;
      screenshot.disabled = true;
      const finish = (blob: Blob | null) => {
        if (!screenshot.onclick) return;
        screenshot.disabled = false;
        if (!blob) {
          ui.setStatus('无法生成游戏画布截图。', true);
          return;
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        ui.setStatus('已开始下载游戏画布截图。');
      };
      try { canvas.toBlob(finish, 'image/png'); }
      catch { finish(null); }
    };
    engine.runRenderLoop(() => {
      const deltaSeconds = frameClock.next(engine.getDeltaTime() / 1000, document.hidden);
      if (deltaSeconds === null) return;
      if (deltaSeconds === 0) performanceStats.resetFrameTiming();
      performanceStats.frameStarted();
      performanceStats.beginFrame();
      try {
        if (!checkpointLoading) {
          performanceStats.measure('lab:host/scheduler', 'host', () => runner.update('simulation', deltaSeconds));
          if (!runner.isPaused) labState.advanceRunTime(deltaSeconds);
        }
        performanceStats.measure('lab:host/camera', 'host', () => cameraSystem.update(deltaSeconds));
        if (!viewport.isBabylonRenderingPaused) {
          performanceStats.measure('lab:host/scheduler', 'host', () => runner.update('presentation', deltaSeconds));
          performanceStats.measure('lab:host/render', 'host', () => scene.render());
          if (!renderedWidth) screenshot.disabled = false;
          renderedWidth = canvas.width;
          renderedHeight = canvas.height;
        }
        performanceStats.measure('lab:host/scheduler', 'host', () => runner.update('debug', deltaSeconds));
      } catch (error) {
        // Fail closed: never continue a partially executed simulation frame.
        runner.setPaused(true);
        if (error instanceof SystemTaskFailure) executionMonitor.fail(error.owner, error);
        context.ui.setStatus(error instanceof Error ? error.message : String(error), true);
        engine.stopRenderLoop();
        console.error(error);
      } finally {
        performanceStats.endFrame();
      }
    });
    context.ui.setStatus(`已组合 ${executionPlan.entries.length} 个 Lab 模块。`);
  } catch (error) {
    screenshot.onclick = null;
    screenshot.disabled = true;
    disposeSources();
    disposeViewportScreenshot();
    disposeConfigToolbar(); ui.disposeConfig();
    disposeFrameClock();
    disposeObjectTree();
    disposeTransforms?.();
    disposeSaveDirectory();
    const cleanupErrors = disposeModules();
    labStatePanel.dispose();
    disposeKeyboardPanel();
    disposeActionPanel(); actions.dispose();
    disposeMemoryPanel();
    disposeServiceDiagnostics();
    disposeCommunicationPanel();
    disposePerformancePanel(); performanceStats.dispose();
    memory.dispose();
    objects.dispose(); workbench.dispose();
    viewport.dispose();
    cameraSystem.dispose();
    keyboard.dispose();
    labState.dispose();
    disposeCommunicationLogPanel();
    disposeExecutionPlanPanel();
    communication.dispose();
    runner.dispose();
    services.clear();
    scene.dispose();
    engine.dispose();
    if (cleanupErrors.length) {
      throw new AggregateError([error, ...cleanupErrors], 'Lab 初始化失败，并且回滚期间发生错误。', { cause: error });
    }
    throw error;
  }

  let disposed = false;
  if (openSource && executionPlan.entries.length) {
    try {
      if (sessionStorage.getItem(sourceKey)) void openSource('');
    } catch { /* Browser storage can be disabled. */ }
  }
  let finalPerformance: ReturnType<LabPerformance['inspect']> | undefined;
  return {
    performance: {
      start() { if (!disposed) performanceStats.start(); },
      stop() { if (!disposed) performanceStats.stop(); },
      clear() { if (!disposed) performanceStats.clear(); },
      inspect() { return finalPerformance ? structuredClone(finalPerformance) : performanceStats.inspect(); },
    },
    context,
    executionPlan,
    moduleIds: executionPlan.entries.map(({ moduleId }) => moduleId),
    dispose() {
      if (disposed) return;
      disposed = true;
      screenshot.onclick = null;
      screenshot.disabled = true;
      disposeSources();
      disposeViewportScreenshot();
      disposeConfigToolbar(); ui.disposeConfig();
      disposeFrameClock();
      disposeObjectTree();
      disposeTransforms?.();
      disposeSaveDirectory();
      const cleanupErrors = disposeModules();
      performanceStats.stop(); finalPerformance = performanceStats.inspect();
      labStatePanel.dispose();
      disposeKeyboardPanel();
      disposeActionPanel(); actions.dispose();
      disposeMemoryPanel();
      disposeServiceDiagnostics();
      disposeCommunicationPanel();
      disposePerformancePanel(); performanceStats.dispose();
      memory.dispose();
      objects.dispose(); workbench.dispose();
      viewport.dispose();
      cameraSystem.dispose();
      keyboard.dispose();
      labState.dispose();
      disposeCommunicationLogPanel();
      disposeExecutionPlanPanel();
      communication.dispose();
      runner.dispose();
      services.clear();
      scene.dispose();
      engine.dispose();
      if (cleanupErrors.length) console.error(new AggregateError(cleanupErrors, 'Lab 模块释放期间发生错误。'));
    },
  };
};
