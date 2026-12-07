import { DUNGEON_SESSION_INFO_MEMORY } from '../dungeon-map-loader/dungeonSession.memory';
import { DUNGEON_PLAYER_STATE_MEMORY, type DungeonPlayerStateData } from '../dungeon-runtime/dungeonRuntime.memory';
import { DUNGEON_PLAYER_SPAWN_MEMORY } from '../player-spawn/playerSpawn.memory';
import { Color3, Constants, MeshBuilder, Vector3, type LinesMesh } from '@babylonjs/core';
import { createDungeonViewConsumer, mapDungeonDisplayPosition, type ResolvedDungeonView } from '@/core/dungeon-view/dungeonOverheadView.ts';
import { DEFAULT_CAMERA_DEAD_ZONE, resolveCameraDeadZoneTarget, smoothCameraFollow, validateCameraDeadZone } from '@/core/dungeon-view/dungeonCameraDeadZone.ts';
import { DUNGEON_PLAYER_CAMERA_VIEW_SERVICE_KEY } from '../dungeon-player-camera/dungeonPlayerCamera.view';
import type { CameraProjection } from '@/core/camera/cameraLabController.ts';
import { validatePlayerCameraProjection, type DungeonPlayerCameraProjectionSettings } from '../dungeon-player-camera/dungeonPlayerCamera.projection';
import {
  createLabField,
  createLabJson,
  createLabStatus,
  createLabSwitch,
  controlSetting,
  defineLabAction,
  type LabModule,
} from '@/labs/kit';
import { dungeonMapChangedEvent } from '../dungeon-map-loader/dungeonMapLoader.protocol';
import {
  dungeonPlayerCameraModeChangedEvent,
  type DungeonPlayerCameraMode,
} from '../dungeon-player-camera/dungeonPlayerCamera.protocol';
import {
  DUNGEON_PLAYER_CAMERA_SERVICE_KEY,
  type DungeonPlayerCameraService,
} from '../dungeon-player-camera/dungeonPlayerCamera.references';

const degToRad = (value: number): number => value * Math.PI / 180;
const viewAction = defineLabAction<DungeonPlayerCameraMode | undefined>('dungeon.camera.view', '切换玩家视角');
const radToDeg = (value: number): number => value * 180 / Math.PI;
const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const DEFAULT_OVERHEAD_DISTANCE = 240;
const DEFAULT_OVERHEAD_FOLLOW_RESPONSE = 50;

const createNumberInput = (value: number, min: number, max: number, step: number): HTMLInputElement => {
  const input = document.createElement('input');
  input.type = 'number';
  input.value = String(value);
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  return input;
};

const readClampedNumber = (input: HTMLInputElement, fallback: number): number => {
  const value = Number(input.value);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(Number(input.max), Math.max(Number(input.min), value));
};

const createModeSelect = (): HTMLSelectElement => {
  const select = document.createElement('select');
  select.append(
    new Option('DRPG 第一人称', 'first-person'),
    new Option('第三人称俯视', 'overhead'),
  );
  return select;
};

export const dungeonPlayerCameraLabModule: LabModule = {
  id: 'dungeon-player-camera',
  dependencies: ['player-movement', 'dungeon-map-loader'],
  setup(context) {
    const playerMemory = context.memory.acquire(DUNGEON_PLAYER_STATE_MEMORY);
    const spawnMemory = context.memory.acquire(DUNGEON_PLAYER_SPAWN_MEMORY);
    const sessionMemory = context.memory.acquire(DUNGEON_SESSION_INFO_MEMORY);
    const panel = context.ui.addPanel('dungeon-player-camera', 'Dungeon 玩家相机');
    const enabledToggle = createLabSwitch('绑定相机到玩家', true);
    const modeSelect = createModeSelect();
    const switchModeButton = document.createElement('button');
    switchModeButton.type = 'button';
    switchModeButton.textContent = '切换视角（V）';
    const keyboardToggle = createLabSwitch('启用 V 键切换视角', true);
    const keyboardInterceptToggle = createLabSwitch('处理后拦截低优先级输入', true);
    const keyboardPreventDefaultToggle = createLabSwitch('阻止浏览器默认行为', true);
    const keyboardPriorityInput = createNumberInput(90, -1000, 1000, 1);
    const keyboardOwnershipStatus = createLabStatus('V 键消费者尚未注册。');
    const eyeHeightInput = createNumberInput(1.65, 0.1, 10, 0.05);
    const pitchInput = createNumberInput(0, -85, 85, 1);
    const freeLookToggle = createLabSwitch('启用拖拽自由观察', true);
    const horizontalLimitInput = createNumberInput(60, 0, 180, 1);
    const lookUpLimitInput = createNumberInput(60, 0, 85, 1);
    const lookDownLimitInput = createNumberInput(45, 0, 85, 1);
    const sensitivityInput = createNumberInput(1, 0.1, 3, 0.1);
    const smoothingInput = createNumberInput(18, 0, 60, 1);
    const autoRecenterToggle = createLabSwitch('松开拖拽后自动回正', true);
    const recenterDurationInput = createNumberInput(0.3, 0, 3, 0.05);
    const recenterActions = document.createElement('div');
    recenterActions.className = 'lab-module-actions';
    const smoothRecenterButton = document.createElement('button');
    smoothRecenterButton.type = 'button';
    smoothRecenterButton.textContent = '平滑回正';
    const immediateRecenterButton = document.createElement('button');
    immediateRecenterButton.type = 'button';
    immediateRecenterButton.textContent = '立即回正';
    recenterActions.append(smoothRecenterButton, immediateRecenterButton);
    const overheadDistanceInput = createNumberInput(DEFAULT_OVERHEAD_DISTANCE, 4, 300, 1);
    overheadDistanceInput.dataset.playerCamera = 'overheadDistance';
    const overheadPitchInput = createNumberInput(55, 15, 85, 1);
    const overheadYawInput = createNumberInput(0, -180, 180, 1);
    const overheadTargetHeightInput = createNumberInput(0.8, -10, 20, 0.1);
    const overheadFollowInput = createNumberInput(DEFAULT_OVERHEAD_FOLLOW_RESPONSE, 0, 60, 1);
    const deadZone = { ...DEFAULT_CAMERA_DEAD_ZONE };
    const deadZoneToggle = createLabSwitch('启用俯视跟随区域', deadZone.enabled);
    const deadZoneWidthInput = createNumberInput(deadZone.width, 0, 1000, 0.5);
    const deadZoneDepthInput = createNumberInput(deadZone.depth, 0, 1000, 0.5);
    const deadZoneDebugToggle = createLabSwitch('显示跟随区域 Debug', deadZone.debug);
    const projectionSettings: DungeonPlayerCameraProjectionSettings = { projection: 'perspective', orthographicSize: null };
    let projectionDirty = true;
    const projectionSelect = document.createElement('select');
    projectionSelect.dataset.playerCamera = 'projection';
    projectionSelect.append(new Option('透视', 'perspective'), new Option('正交', 'orthographic'));
    const orthographicSizeInput = createNumberInput(context.cameraController.state.orthographicSize,
      context.cameraController.state.orthographicMinSize, context.cameraController.state.orthographicMaxSize, 0.1);
    orthographicSizeInput.dataset.playerCamera = 'orthographicSize';
    orthographicSizeInput.value = '';
    orthographicSizeInput.placeholder = '首次切换时匹配当前构图';
    const status = createLabStatus('等待 Dungeon Runtime。');
    const externalViewNote = createLabStatus('');
    const debug = createLabJson();
    panel.content.append(
      enabledToggle.row,
      createLabField('当前玩家视角', modeSelect),
      switchModeButton,
      keyboardToggle.row,
      createLabField('V 键输入优先级', keyboardPriorityInput),
      keyboardInterceptToggle.row,
      keyboardPreventDefaultToggle.row,
      keyboardOwnershipStatus,
      createLabField('玩家脚底以上眼高（世界单位）', eyeHeightInput),
      createLabField('基础俯仰角（度）', pitchInput),
      freeLookToggle.row,
      createLabField('水平观察范围（±度）', horizontalLimitInput),
      createLabField('向上观察范围（度）', lookUpLimitInput),
      createLabField('向下观察范围（度）', lookDownLimitInput),
      createLabField('拖拽灵敏度倍率', sensitivityInput),
      createLabField('观察平滑响应（1/秒，0=立即）', smoothingInput),
      autoRecenterToggle.row,
      createLabField('回正耗时（秒）', recenterDurationInput),
      recenterActions,
      createLabField('俯视投影（第一人称固定透视）', projectionSelect),
      createLabField('正交垂直可见半范围（世界单位）', orthographicSizeInput),
      createLabField('俯视镜头距离（世界单位；正交缩放由可见范围控制）', overheadDistanceInput),
      createLabField('俯视仰角（度）', overheadPitchInput),
      createLabField('俯视水平朝向（度，0=北朝上）', overheadYawInput),
      createLabField('俯视目标高度', overheadTargetHeightInput),
      createLabField('俯视跟随响应（0=立即）', overheadFollowInput),
      deadZoneToggle.row,
      createLabField('跟随区域宽度 X（世界单位）', deadZoneWidthInput),
      createLabField('跟随区域深度 Z（世界单位）', deadZoneDepthInput),
      deadZoneDebugToggle.row,
      status,
      externalViewNote,
      debug,
    );

    const previousMode = context.cameraController.state.mode;
    const previousProjection = context.cameraController.state.projection;
    const previousOrthographicSize = context.cameraController.state.orthographicSize;
    let current: DungeonPlayerStateData | null = playerMemory.current;
    let activeMode = modeSelect.value as DungeonPlayerCameraMode;
    const modeListeners = new Set<() => void>();
    let externalView: ResolvedDungeonView | null = null;
    let savedConstraints: Pick<typeof context.cameraController.state, 'viewLocked' | 'lowerAlphaLimit' | 'upperAlphaLimit' | 'lowerBetaLimit' | 'upperBetaLimit'> | null = null;
    let tileTopOffset = 0;
    let lastDebugTime = 0;
    let dragPointerId: number | null = null;
    let currentYawOffset = 0;
    let currentPitchOffset = 0;
    let targetYawOffset = 0;
    let targetPitchOffset = 0;
    let recenterElapsed = 0;
    let recenterDuration = 0;
    let recenterFromYaw = 0;
    let recenterFromPitch = 0;
    let recentering = false;
    const eyePosition = Vector3.Zero();
    const pose = { position: eyePosition, yaw: 0, pitch: 0 };
    const overheadTarget = Vector3.Zero();
    const desiredOverheadTarget = Vector3.Zero();
    const overheadVelocity = Vector3.Zero();
    let overheadTargetInitialized = false;
    let deadZoneMarker: LinesMesh | null = null;
    const syncDeadZoneMarker = (groundY: number): void => {
      const visible = deadZone.enabled && deadZone.debug && activeMode === 'overhead' && enabledToggle.input.checked && overheadTargetInitialized;
      if (!visible) { deadZoneMarker?.setEnabled(false); return; }
      if (!deadZoneMarker) {
        deadZoneMarker = MeshBuilder.CreateLines('dungeon-camera-dead-zone', { points: [
          new Vector3(-.5, 0, -.5), new Vector3(.5, 0, -.5), new Vector3(.5, 0, .5),
          new Vector3(-.5, 0, .5), new Vector3(-.5, 0, -.5),
        ] }, context.scene);
        deadZoneMarker.color = Color3.FromHexString('#38f5ae'); deadZoneMarker.isPickable = false;
        deadZoneMarker.alwaysSelectAsActiveMesh = true;
        deadZoneMarker.renderingGroupId = 3;
        if (deadZoneMarker.material) { deadZoneMarker.material.depthFunction = Constants.ALWAYS; deadZoneMarker.material.disableDepthWrite = true; }
      }
      deadZoneMarker.setEnabled(true);
      deadZoneMarker.scaling.set(deadZone.width, 1, deadZone.depth);
      deadZoneMarker.position.set(overheadTarget.x, groundY + tileTopOffset + .08, overheadTarget.z);
    };
    const syncProjectionControls = (): void => {
      for (const input of [projectionSelect, orthographicSizeInput, overheadPitchInput, overheadYawInput]) input.parentElement!.hidden = externalView !== null;
      externalViewNote.hidden = !externalView;
      externalViewNote.textContent = externalView ? `由统一俯视配置控制：${externalView.config.pitchDeg}° / ${externalView.config.projection === 'orthographic' ? `正交，半范围 ${externalView.config.orthographicSize}` : '透视'}` : '';
      projectionSelect.value = projectionSettings.projection;
      projectionSelect.disabled = !enabledToggle.input.checked || activeMode !== 'overhead';
      orthographicSizeInput.disabled = projectionSelect.disabled || projectionSettings.projection !== 'orthographic';
      overheadDistanceInput.disabled = projectionSelect.disabled;
      if (document.activeElement !== orthographicSizeInput) orthographicSizeInput.value = projectionSettings.orthographicSize === null ? '' : String(projectionSettings.orthographicSize);
    };
    // When the shared panel or native wheel changes the actual camera, read it back
    // rather than restoring stale module UI values on the following frame.
    const readSharedProjection = (): void => {
      if (externalView || projectionDirty || !enabledToggle.input.checked || activeMode !== 'overhead'
        || context.cameraController.state.mode !== 'orbit') return;
      context.cameraController.refreshStateFromActiveCamera();
      projectionSettings.projection = context.cameraController.state.projection;
      if (projectionSettings.projection === 'orthographic') projectionSettings.orthographicSize = context.cameraController.state.orthographicSize;
    };

    const updateTileTopOffset = (): void => {
      const spawn = spawnMemory.current;
      if (!current || !spawn || spawn.loadId !== current.loadId) {
        tileTopOffset = 0;
        return;
      }
      tileTopOffset = spawn.tileSize[1] / 2;
    };

    const binding = {
      readPose: () => {
        if (!enabledToggle.input.checked || activeMode !== 'first-person' || !current) return null;
        const [x, y, z] = mapDungeonDisplayPosition(externalView, current.playerWorldPosition);
        eyePosition.set(x, y + tileTopOffset + readClampedNumber(eyeHeightInput, 1.65), z);
        pose.yaw = current.playerWorldRotationY + currentYawOffset;
        pose.pitch = degToRad(readClampedNumber(pitchInput, 0)) + currentPitchOffset;
        return pose;
      },
    };

    const cancelRecenter = (): void => { recentering = false; };
    const recenterImmediately = (): void => {
      cancelRecenter();
      currentYawOffset = 0;
      currentPitchOffset = 0;
      targetYawOffset = 0;
      targetPitchOffset = 0;
      context.cameraController.applyPose();
      refreshDebug(true);
    };
    const startSmoothRecenter = (): boolean => {
      targetYawOffset = 0;
      targetPitchOffset = 0;
      recenterFromYaw = currentYawOffset;
      recenterFromPitch = currentPitchOffset;
      recenterElapsed = 0;
      recenterDuration = readClampedNumber(recenterDurationInput, 0.3);
      recentering = recenterDuration > 0
        && (Math.abs(currentYawOffset) > 1e-5 || Math.abs(currentPitchOffset) > 1e-5);
      if (!recentering) recenterImmediately();
      return recentering;
    };

    const finishDragging = (pointerId: number): void => {
      if (dragPointerId !== pointerId) return;
      dragPointerId = null;
      if (context.canvas.hasPointerCapture(pointerId)) context.canvas.releasePointerCapture(pointerId);
      const startedRecenter = autoRecenterToggle.input.checked && startSmoothRecenter();
      status.textContent = autoRecenterToggle.input.checked
        ? startedRecenter
          ? '拖拽结束，正在平滑回正；玩家朝向保持不变。'
          : '拖拽结束，镜头已经位于玩家正前方。'
        : '拖拽结束，保留当前观察偏移；玩家朝向保持不变。';
    };

    const onPointerDown = (event: PointerEvent): void => {
      if (!context.cameraController.inputEnabled || event.button !== 0 || !enabledToggle.input.checked
        || activeMode !== 'first-person' || !freeLookToggle.input.checked) return;
      dragPointerId = event.pointerId;
      cancelRecenter();
      context.canvas.setPointerCapture(event.pointerId);
      status.textContent = '正在自由观察；只改变镜头偏移，不改变玩家朝向。';
      event.preventDefault();
    };
    const onPointerMove = (event: PointerEvent): void => {
      if (dragPointerId !== event.pointerId) return;
      if (!context.cameraController.inputEnabled) { finishDragging(event.pointerId); return; }
      const sensitivity = readClampedNumber(sensitivityInput, 1) * 0.0025;
      const horizontalLimit = degToRad(readClampedNumber(horizontalLimitInput, 60));
      const upLimit = degToRad(readClampedNumber(lookUpLimitInput, 60));
      const downLimit = degToRad(readClampedNumber(lookDownLimitInput, 45));
      targetYawOffset = clamp(targetYawOffset + event.movementX * sensitivity, -horizontalLimit, horizontalLimit);
      targetPitchOffset = clamp(targetPitchOffset - event.movementY * sensitivity, -downLimit, upLimit);
      event.preventDefault();
    };
    const onPointerUp = (event: PointerEvent): void => finishDragging(event.pointerId);
    const onLostPointerCapture = (event: PointerEvent): void => finishDragging(event.pointerId);

    context.canvas.addEventListener('pointerdown', onPointerDown);
    context.canvas.addEventListener('pointermove', onPointerMove);
    context.canvas.addEventListener('pointerup', onPointerUp);
    context.canvas.addEventListener('pointercancel', onPointerUp);
    context.canvas.addEventListener('lostpointercapture', onLostPointerCapture);

    const applyOverheadPose = (deltaSeconds: number, snap = false, restoreUnbound = false): void => {
      if (!current || (!enabledToggle.input.checked && !restoreUnbound)) return;
      readSharedProjection();
      context.cameraController.setMode('orbit');
      const [x, y, z] = mapDungeonDisplayPosition(externalView, current.playerWorldPosition);
      desiredOverheadTarget.set(
        x,
        y + tileTopOffset + readClampedNumber(overheadTargetHeightInput, 0.8),
        z,
      );
      if (snap || !overheadTargetInitialized) {
        overheadTarget.copyFrom(desiredOverheadTarget);
        overheadVelocity.setAll(0);
        overheadTargetInitialized = true;
      } else {
        if (deadZone.enabled) {
          desiredOverheadTarget.x = resolveCameraDeadZoneTarget(overheadTarget.x, x, deadZone.width);
          desiredOverheadTarget.z = resolveCameraDeadZoneTarget(overheadTarget.z, z, deadZone.depth);
        }
        const response = readClampedNumber(overheadFollowInput, DEFAULT_OVERHEAD_FOLLOW_RESPONSE);
        const nextX = smoothCameraFollow(overheadTarget.x, desiredOverheadTarget.x, overheadVelocity.x, response, deltaSeconds);
        const nextY = smoothCameraFollow(overheadTarget.y, desiredOverheadTarget.y, overheadVelocity.y, response, deltaSeconds);
        const nextZ = smoothCameraFollow(overheadTarget.z, desiredOverheadTarget.z, overheadVelocity.z, response, deltaSeconds);
        overheadTarget.set(nextX.position, nextY.position, nextZ.position);
        overheadVelocity.set(nextX.velocity, nextY.velocity, nextZ.velocity);
      }
      syncDeadZoneMarker(y);
      const cameraState = context.cameraController.state;
      cameraState.orbitCenter.copyFrom(overheadTarget);
      cameraState.orbitYaw = degToRad(externalView?.config.yawDeg ?? readClampedNumber(overheadYawInput, 0));
      cameraState.orbitPitchDeg = externalView?.config.pitchDeg ?? readClampedNumber(overheadPitchInput, 55);
      if (externalView) Object.assign(cameraState, { viewLocked: true, lowerAlphaLimit: null, upperAlphaLimit: null, lowerBetaLimit: .0001, upperBetaLimit: Math.PI - .0001 });
      cameraState.orbitRadius = readClampedNumber(overheadDistanceInput, DEFAULT_OVERHEAD_DISTANCE);
      context.cameraController.applyPose();
      const projection = externalView?.config.projection ?? projectionSettings.projection;
      const size = externalView?.config.orthographicSize ?? projectionSettings.orthographicSize;
      if (cameraState.projection !== projection) context.cameraController.setProjection(projection);
      if (projection === 'orthographic') {
        if (size !== null) context.cameraController.setOrthographicSize(size);
        if (!externalView) projectionSettings.orthographicSize = cameraState.orthographicSize;
      }
      projectionDirty = false;
      syncProjectionControls();
    };

    const syncBinding = (snapOverhead = false): void => {
      if (activeMode !== 'overhead' || !enabledToggle.input.checked) deadZoneMarker?.setEnabled(false);
      projectionDirty = true;
      syncProjectionControls();
      if (enabledToggle.input.checked && activeMode === 'first-person') {
        context.cameraController.bindFirstPersonPose(binding);
        context.cameraController.setMode('firstPerson');
        status.textContent = current
          ? '已由 Dungeon Runtime 驱动位置与朝向；Camera 原生 WASD 不参与移动。'
          : '第一人称绑定已开启，等待 Dungeon Runtime。';
      } else if (enabledToggle.input.checked) {
        context.cameraController.bindFirstPersonPose(null);
        applyOverheadPose(0, snapOverhead);
        status.textContent = current
          ? '第三人称俯视跟随玩家；移动输入仍使用地图绝对方向。'
          : '俯视绑定已开启，等待 Dungeon Runtime。';
      } else {
        context.cameraController.bindFirstPersonPose(null);
        status.textContent = '玩家相机绑定已关闭，可从 Camera 面板自由切换模式。';
      }
    };

    const setPlayerCameraMode = (
      mode: DungeonPlayerCameraMode,
      reason: 'ui' | 'keyboard' | 'service',
    ): void => {
      if (activeMode === mode) return;
      const previousPlayerMode = activeMode;
      readSharedProjection();
      activeMode = mode;
      modeSelect.value = mode;
      if (dragPointerId !== null) finishDragging(dragPointerId);
      recenterImmediately();
      overheadTargetInitialized = false;
      syncBinding(mode === 'overhead');
      modeListeners.forEach(listener => listener());
      void context.communication.publish(dungeonPlayerCameraModeChangedEvent, {
        mode,
        previousMode: previousPlayerMode,
        reason,
      });
      refreshDebug(true);
    };

    const togglePlayerCameraMode = (reason: 'ui' | 'keyboard' | 'service'): void => {
      setPlayerCameraMode(activeMode === 'first-person' ? 'overhead' : 'first-person', reason);
    };
    const unregisterViewAction = context.actions.register(viewAction, 'dungeon-player-camera', (mode, source) => {
      if (context.viewport.isBabylonInputPaused) return { status: 'ignored', reason: '当前覆盖层暂停了相机输入' };
      if (mode) setPlayerCameraMode(mode, source);
      else togglePlayerCameraMode(source);
      return { status: 'handled' };
    });

    const cameraService: DungeonPlayerCameraService = {
      get mode() { return activeMode; },
      get bindingEnabled() { return enabledToggle.input.checked; },
      subscribe: listener => { modeListeners.add(listener); return () => { modeListeners.delete(listener); }; },
      setMode: (mode) => setPlayerCameraMode(mode, 'service'),
      toggleMode: () => togglePlayerCameraMode('service'),
    };
    context.services.set(DUNGEON_PLAYER_CAMERA_SERVICE_KEY, cameraService);
    const viewConsumer = createDungeonViewConsumer(view => {
      const wasExternallyControlled = externalView !== null;
      if (!externalView && view) {
        readSharedProjection();
        const s = context.cameraController.state;
        savedConstraints = { viewLocked: s.viewLocked, lowerAlphaLimit: s.lowerAlphaLimit, upperAlphaLimit: s.upperAlphaLimit, lowerBetaLimit: s.lowerBetaLimit, upperBetaLimit: s.upperBetaLimit };
      }
      if (!view && savedConstraints) { Object.assign(context.cameraController.state, savedConstraints); savedConstraints = null; }
      externalView = view;
      projectionDirty = true;
      overheadTargetInitialized = false;
      syncProjectionControls();
      if (activeMode === 'overhead') applyOverheadPose(0, true,
        wasExternallyControlled && !view && context.cameraController.state.mode === 'orbit');
      else if (enabledToggle.input.checked) context.cameraController.applyPose();
    });
    context.services.set(DUNGEON_PLAYER_CAMERA_VIEW_SERVICE_KEY, viewConsumer);

    const refreshDebug = (force = false): void => {
      if (panel.content.hidden) return;
      const now = performance.now();
      if (!force && now - lastDebugTime < 250) return;
      lastDebugTime = now;
      const camera = context.cameraController.activeCamera;
      debug.textContent = JSON.stringify({
        bindingEnabled: enabledToggle.input.checked,
        playerCameraMode: activeMode,
        cameraMode: context.cameraController.state.mode,
        projection: context.cameraController.state.projection,
        overheadProjection: projectionSettings.projection,
        orthographicSize: projectionSettings.orthographicSize,
        mapId: current && sessionMemory.current.loadId === current.loadId ? sessionMemory.current.mapId : null,
        playerTile: current?.playerPosition ?? null,
        playerFacing: current?.playerFacing ?? null,
        playerWorldPosition: current?.playerWorldPosition ?? null,
        playerYawDeg: current ? radToDeg(current.playerWorldRotationY) : null,
        tileTopOffset,
        eyeHeight: readClampedNumber(eyeHeightInput, 1.65),
        freeLookEnabled: freeLookToggle.input.checked,
        dragging: dragPointerId !== null,
        recentering,
        autoRecenterOnRelease: autoRecenterToggle.input.checked,
        currentYawOffsetDeg: radToDeg(currentYawOffset),
        currentPitchOffsetDeg: radToDeg(currentPitchOffset),
        targetYawOffsetDeg: radToDeg(targetYawOffset),
        targetPitchOffsetDeg: radToDeg(targetPitchOffset),
        overheadTarget: overheadTargetInitialized ? overheadTarget.asArray() : null,
        overheadFollowArea: { ...deadZone },
        cameraPosition: [camera.position.x, camera.position.y, camera.position.z],
        cameraYawDeg: radToDeg(camera.rotation.y),
        cameraPitchDeg: radToDeg(-camera.rotation.x),
      }, null, 2);
    };

    const projectionRegistration = context.labState.registerReference({
      moduleId: 'dungeon-player-camera', key: 'projection', version: 1,
      value: projectionSettings,
      inspect: (value) => ({ ...value }),
      save: {
        serialize: (value) => { readSharedProjection(); return { ...value }; },
        validate: validatePlayerCameraProjection,
        restore: (value, saved) => { Object.assign(value, saved); projectionDirty = true; },
        afterRestore: () => { syncBinding(); refreshDebug(true); },
      },
    });
    const deadZoneRegistration = context.labState.registerReference({
      moduleId: 'dungeon-player-camera', key: 'follow-area', version: 1, value: deadZone,
      inspect: value => ({ ...value }),
      save: { serialize: value => ({ ...value }), validate: validateCameraDeadZone,
        restore: (value, saved) => { Object.assign(value, saved); },
        afterRestore: () => {
          deadZoneToggle.input.checked = deadZone.enabled; deadZoneDebugToggle.input.checked = deadZone.debug;
          deadZoneWidthInput.value = String(deadZone.width); deadZoneDepthInput.value = String(deadZone.depth);
          if (activeMode === 'overhead') applyOverheadPose(0); refreshDebug(true);
        } },
    });
    const updateDeadZone = () => {
      deadZone.enabled = deadZoneToggle.input.checked; deadZone.debug = deadZoneDebugToggle.input.checked;
      deadZone.width = readClampedNumber(deadZoneWidthInput, 8); deadZone.depth = readClampedNumber(deadZoneDepthInput, 8);
      deadZoneRegistration.markChanged();
      if (activeMode === 'overhead') applyOverheadPose(0);
      if (!deadZone.enabled || !deadZone.debug) deadZoneMarker?.setEnabled(false);
      refreshDebug(true);
    };
    deadZoneToggle.input.addEventListener('change', updateDeadZone);
    deadZoneDebugToggle.input.addEventListener('change', updateDeadZone);
    deadZoneWidthInput.addEventListener('input', updateDeadZone);
    deadZoneDepthInput.addEventListener('input', updateDeadZone);
    projectionSelect.addEventListener('change', () => {
      if (projectionSelect.disabled) return;
      readSharedProjection();
      projectionSettings.projection = projectionSelect.value as CameraProjection;
      projectionDirty = true;
      applyOverheadPose(0);
      syncProjectionControls();
      projectionRegistration.markChanged();
      refreshDebug(true);
    });
    orthographicSizeInput.addEventListener('input', () => {
      if (orthographicSizeInput.disabled || !orthographicSizeInput.value.trim()) return;
      projectionSettings.orthographicSize = readClampedNumber(orthographicSizeInput, context.cameraController.state.orthographicSize);
      projectionDirty = true;
      applyOverheadPose(0);
      projectionRegistration.markChanged();
      refreshDebug(true);
    });

    enabledToggle.input.addEventListener('change', () => {
      if (!enabledToggle.input.checked && dragPointerId !== null) finishDragging(dragPointerId);
      syncBinding(activeMode === 'overhead');
      modeListeners.forEach(listener => listener());
      refreshDebug(true);
    });
    modeSelect.addEventListener('change', () => {
      context.actions.dispatch(viewAction, 'ui', modeSelect.value as DungeonPlayerCameraMode);
      modeSelect.value = activeMode;
    });
    switchModeButton.addEventListener('click', () => context.actions.dispatch(viewAction, 'ui', undefined));
    freeLookToggle.input.addEventListener('change', () => {
      if (!freeLookToggle.input.checked) {
        if (dragPointerId !== null) finishDragging(dragPointerId);
        const startedRecenter = startSmoothRecenter();
        status.textContent = startedRecenter
          ? '自由观察已关闭，镜头正在回到玩家正前方。'
          : '自由观察已关闭，镜头已经位于玩家正前方。';
      }
      refreshDebug(true);
    });
    eyeHeightInput.addEventListener('input', () => {
      context.cameraController.applyPose();
      refreshDebug(true);
    });
    pitchInput.addEventListener('input', () => {
      context.cameraController.applyPose();
      refreshDebug(true);
    });
    smoothRecenterButton.addEventListener('click', () => {
      status.textContent = startSmoothRecenter()
        ? '正在平滑回正；玩家朝向保持不变。'
        : '镜头已经位于玩家正前方。';
    });
    immediateRecenterButton.addEventListener('click', () => {
      recenterImmediately();
      status.textContent = '镜头已立即回正；玩家朝向保持不变。';
    });
    for (const input of [
      overheadDistanceInput,
      overheadPitchInput,
      overheadYawInput,
      overheadTargetHeightInput,
      overheadFollowInput,
    ]) {
      input.addEventListener('input', () => {
        if (activeMode === 'overhead') applyOverheadPose(0);
        refreshDebug(true);
      });
    }

    const keyboardRegistration = context.keyboard.register({
      id: 'dungeon-player-camera',
      label: 'Dungeon 玩家相机切换',
      keys: ['KeyV'],
      actionHints: [{ actionId: viewAction.id, label: '切换视角', keys: () => context.viewport.isBabylonInputPaused ? [] : ['KeyV'] }],
      enabled: keyboardToggle.input.checked,
      priority: Number(keyboardPriorityInput.value),
      intercept: keyboardInterceptToggle.input.checked,
      preventDefault: keyboardPreventDefaultToggle.input.checked,
      // Controller 参数常用 number/select；这些控件聚焦时 V 仍应是全局视角快捷键。
      // 真正的文本编辑控件仍保留 V 给用户输入。
      allowWhenEditing: true,
      onKeyDown: (event) => {
        const target = event.nativeEvent?.target;
        if (target instanceof HTMLTextAreaElement
          || (target instanceof HTMLElement && target.isContentEditable)
          || (target instanceof HTMLInputElement
            && !['number', 'range', 'checkbox', 'radio', 'button', 'submit', 'reset'].includes(target.type))) {
          return 'ignored';
        }
        if (event.repeat) return context.viewport.isBabylonInputPaused ? 'ignored' : 'handled';
        return context.actions.dispatch(viewAction, 'keyboard', undefined).status !== 'ignored'
          ? 'handled' : 'ignored';
      },
      onOwnershipChanged: (ownedCodes) => {
        keyboardOwnershipStatus.textContent = ownedCodes.has('KeyV')
          ? '当前优先拥有：KeyV。'
          : '当前未拥有 KeyV；请检查全局键盘开关、输入锁或更高优先级消费者。';
      },
    });
    keyboardToggle.input.addEventListener('change', () => {
      keyboardRegistration.setEnabled(keyboardToggle.input.checked);
    });
    keyboardPriorityInput.addEventListener('input', () => {
      const value = Number(keyboardPriorityInput.value);
      if (Number.isFinite(value)) keyboardRegistration.setPriority(value);
    });
    keyboardInterceptToggle.input.addEventListener('change', () => {
      keyboardRegistration.setIntercept(keyboardInterceptToggle.input.checked);
    });
    keyboardPreventDefaultToggle.input.addEventListener('change', () => {
      keyboardRegistration.setPreventDefault(keyboardPreventDefaultToggle.input.checked);
    });
    const syncKeyboardControls = () => {
      const settings = context.keyboard.getConsumer(keyboardRegistration.id);
      if (!settings) return;
      keyboardToggle.input.checked = settings.enabled;
      keyboardPriorityInput.value = String(settings.priority);
      keyboardInterceptToggle.input.checked = settings.intercept;
      keyboardPreventDefaultToggle.input.checked = settings.preventDefault;
    };
    const offKeyboardChanged = context.keyboard.subscribe(syncKeyboardControls);
    syncKeyboardControls();

    const stopFrameTask = context.scheduler.register({
      id: 'update', phase: 'presentation', order: 100, description: '玩家相机平滑和姿态',
      run: (deltaSeconds) => {
        if (!context.cameraController.inputEnabled && dragPointerId !== null) finishDragging(dragPointerId);
        deltaSeconds = Math.min(0.1, deltaSeconds);
        if (recentering) {
          recenterElapsed += deltaSeconds;
          const progress = clamp(recenterElapsed / recenterDuration, 0, 1);
          const eased = 1 - (1 - progress) ** 3;
          currentYawOffset = recenterFromYaw * (1 - eased);
          currentPitchOffset = recenterFromPitch * (1 - eased);
          if (progress >= 1) {
            currentYawOffset = 0;
            currentPitchOffset = 0;
            recentering = false;
            status.textContent = '镜头已平滑回正；玩家朝向保持不变。';
          }
        } else {
          const response = readClampedNumber(smoothingInput, 18);
          const alpha = response <= 0 ? 1 : 1 - Math.exp(-response * deltaSeconds);
          currentYawOffset += (targetYawOffset - currentYawOffset) * alpha;
          currentPitchOffset += (targetPitchOffset - currentPitchOffset) * alpha;
        }
        if (enabledToggle.input.checked) {
          if (activeMode === 'first-person') {
            if (context.cameraController.state.mode !== 'firstPerson') {
              context.cameraController.setMode('firstPerson');
            } else context.cameraController.applyPose();
          } else applyOverheadPose(deltaSeconds);
        }
        refreshDebug();
      },
    });
    const offMapChanged = context.communication.on(dungeonMapChangedEvent, (changed) => {
      const loaded = playerMemory.current;
      if (!loaded || loaded.loadId !== changed.loadId) return;
      current = loaded;
      updateTileTopOffset();
      overheadTargetInitialized = false;
      syncBinding(true);
      refreshDebug(true);
    });

    updateTileTopOffset();
    syncBinding();
    refreshDebug(true);
    const rememberedSettings = context.ui.registerSettings('dungeon-player-camera', [
      controlSetting('enabled', '绑定相机到玩家', enabledToggle.input, { defaultRemember: true, legacyKey: 'dungeon-player-camera/enabled' }),
      controlSetting('mode', '当前玩家视角', modeSelect),
      controlSetting('keyboard-enabled', '启用 V 键切换视角', keyboardToggle.input, { defaultRemember: true, legacyKey: 'dungeon-player-camera/keyboard-enabled' }),
      controlSetting('keyboard-priority', 'V 键输入优先级', keyboardPriorityInput),
      controlSetting('keyboard-intercept', '处理后拦截低优先级输入', keyboardInterceptToggle.input),
      controlSetting('keyboard-prevent-default', '阻止浏览器默认行为', keyboardPreventDefaultToggle.input),
      controlSetting('eye-height', '玩家脚底以上眼高', eyeHeightInput),
      controlSetting('pitch', '基础俯仰角', pitchInput),
      controlSetting('free-look', '启用拖拽自由观察', freeLookToggle.input),
      controlSetting('horizontal-limit', '水平观察范围', horizontalLimitInput),
      controlSetting('look-up-limit', '向上观察范围', lookUpLimitInput),
      controlSetting('look-down-limit', '向下观察范围', lookDownLimitInput),
      controlSetting('sensitivity', '拖拽灵敏度倍率', sensitivityInput),
      controlSetting('look-response', '观察平滑响应', smoothingInput),
      controlSetting('auto-recenter', '松开拖拽后自动回正', autoRecenterToggle.input),
      controlSetting('recenter-duration', '回正耗时', recenterDurationInput),
      controlSetting('projection', '俯视投影', projectionSelect),
      controlSetting('orthographic-size', '正交垂直可见半范围', orthographicSizeInput, {
        read: () => orthographicSizeInput.value.trim() ? Number(orthographicSizeInput.value) : null,
        write: value => { orthographicSizeInput.value = value === null ? '' : String(value); },
        valid: value => value === null || typeof value === 'number' && Number.isFinite(value)
          && value >= Number(orthographicSizeInput.min) && value <= Number(orthographicSizeInput.max),
      }),
      controlSetting('overhead-distance', '俯视镜头距离', overheadDistanceInput),
      controlSetting('overhead-pitch', '俯视仰角', overheadPitchInput),
      controlSetting('overhead-yaw', '俯视水平朝向', overheadYawInput),
      controlSetting('overhead-target-height', '俯视目标高度', overheadTargetHeightInput),
      controlSetting('overhead-response', '俯视跟随响应', overheadFollowInput),
      controlSetting('follow-area-enabled', '启用俯视跟随区域', deadZoneToggle.input),
      controlSetting('follow-area-width', '跟随区域宽度 X', deadZoneWidthInput),
      controlSetting('follow-area-depth', '跟随区域深度 Z', deadZoneDepthInput),
      controlSetting('follow-area-debug', '显示跟随区域 Debug', deadZoneDebugToggle.input),
    ], () => {
      const mode = modeSelect.value as DungeonPlayerCameraMode;
      const keyboard = { enabled: keyboardToggle.input.checked, priority: Number(keyboardPriorityInput.value),
        intercept: keyboardInterceptToggle.input.checked, preventDefault: keyboardPreventDefaultToggle.input.checked };
      projectionSettings.projection = projectionSelect.value as CameraProjection;
      projectionSettings.orthographicSize = orthographicSizeInput.value.trim() ? Number(orthographicSizeInput.value) : null;
      projectionDirty = true;
      keyboardRegistration.setEnabled(keyboard.enabled); keyboardRegistration.setPriority(keyboard.priority);
      keyboardRegistration.setIntercept(keyboard.intercept); keyboardRegistration.setPreventDefault(keyboard.preventDefault);
      updateDeadZone();
      setPlayerCameraMode(mode, 'ui'); syncBinding(true); refreshDebug(true);
    });
    return () => {
      rememberedSettings.dispose();
      viewConsumer.dispose();
      modeListeners.clear();
      context.services.delete(DUNGEON_PLAYER_CAMERA_VIEW_SERVICE_KEY);
      context.services.delete(DUNGEON_PLAYER_CAMERA_SERVICE_KEY);
      offMapChanged();
      projectionRegistration.unregister();
      deadZoneRegistration.unregister();
      deadZoneMarker?.dispose();
      keyboardRegistration.dispose();
      unregisterViewAction();
      offKeyboardChanged();
      stopFrameTask();
      context.canvas.removeEventListener('pointerdown', onPointerDown);
      context.canvas.removeEventListener('pointermove', onPointerMove);
      context.canvas.removeEventListener('pointerup', onPointerUp);
      context.canvas.removeEventListener('pointercancel', onPointerUp);
      context.canvas.removeEventListener('lostpointercapture', onLostPointerCapture);
      if (dragPointerId !== null && context.canvas.hasPointerCapture(dragPointerId)) {
        context.canvas.releasePointerCapture(dragPointerId);
      }
      context.cameraController.bindFirstPersonPose(null);
      context.cameraController.setMode(previousMode);
      if (previousMode === 'orbit' || previousMode === 'lockPan') {
        context.cameraController.setProjection(previousProjection);
        context.cameraController.setOrthographicSize(previousOrthographicSize);
      }
      panel.root.remove();
    };
  },
};

/** @deprecated 新 Lab 应使用 dungeon-player-camera；此 ID 仅保留旧组合配置兼容。 */
export const dungeonFirstPersonCameraLabModule: LabModule = {
  id: 'dungeon-first-person-camera',
  dependencies: ['dungeon-player-camera'],
  setup() {},
};
