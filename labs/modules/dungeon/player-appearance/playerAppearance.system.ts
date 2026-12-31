import { identifyStackMesh } from '../dungeon-agent/dungeonStackVisual';
import { DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID } from '@/core/dungeon-traversal';
import { createPlayerAppearancePanel } from './playerAppearance.panel';
import { moduleId, defaultAnimationSpeeds, runFramePatterns, defaultRunPreview, isRunFramePattern, isAnimationFps, defaultBlinkRange, isIdleCycleCount, type ComparisonLayout, isComparisonLayout, defaultSampling, prescaleFactors, centeredOffsets, type PlayerAppearanceConfig, isTextureSampling, offsetField } from './playerAppearance.config';
import { Constants, TransformNode } from '@babylonjs/core';
import { getDungeonMovementDirectionVector } from '@/core/dungeon-movement/dungeonMovement.direction';
import { mapDungeonDisplayPosition } from '@/core/dungeon-view/dungeonOverheadView';
import { resolveAppAssetUrl } from '@/core/resources/appAssetUrl';
import { createAtlasSpritePlane } from '@/core/sprite/render/createAtlasSpritePlane';
import type { SpriteFrameRegion } from '@/core/sprite/types/sprite.types';
import type { LabModule } from '@/labs/kit';
import { DUNGEON_OVERHEAD_VIEW_SERVICE_KEY, type DungeonOverheadViewService } from '../dungeon-overhead-view/dungeonOverheadView.references';
import { DUNGEON_PLAYER_CAMERA_SERVICE_KEY, type DungeonPlayerCameraService } from '../dungeon-player-camera/dungeonPlayerCamera.references';
import { DUNGEON_PLAYER_STATE_MEMORY } from '../dungeon-runtime/dungeonRuntime.memory';
import { DUNGEON_PLAYER_SPAWN_MEMORY } from '../player-spawn/playerSpawn.memory';

const frameSize = { w: 30, h: 40 };
const frame = (frameName: string, x: number, y: number): SpriteFrameRegion => ({
  frameName,
  frame: { x, y, ...frameSize },
  spriteSourceSize: { x: 0, y: 0, ...frameSize },
  sourceSize: frameSize,
  atlasSize: { w: 62, h: 83 },
  rotated: false,
  trimmed: false,
});

const frames = {
  back: frame('back', 0, 1),
  right: frame('right', 32, 1),
  front: frame('front', 0, 43),
  left: frame('left', 32, 43),
};
const directionPreviews = [
  { region: frames.back, x: 0, y: 1 },
  { region: frames.front, x: 0, y: -1 },
  { region: frames.left, x: -1, y: 0 },
  { region: frames.right, x: 1, y: 0 },
];

const atlasPath = 'resources/神彩怒放主角.png';
const comparisonAtlasPaths = [atlasPath, 'resources/神彩怒放主角2.png', 'resources/神彩怒放主角3.png'];
const comparisonFrames = [frames.front, frames.back, frames.left, frames.right];
const animationPaths = {
  idle: 'resources/神彩怒放 主角 待机-Sheet.png',
  walk: 'resources/神彩怒放 主角 步行-Sheet.png',
};
type Animation = keyof typeof animationPaths;
const sheetCell = { w: 32, h: 48 };
const sheetFrames = Array.from({ length: 8 }, (_, row) =>
  (['back', 'front', 'right', 'left'] as const).map((direction, column): SpriteFrameRegion => ({
    frameName: direction,
    frame: { x: column * sheetCell.w, y: row * sheetCell.h, ...sheetCell },
    spriteSourceSize: { x: 0, y: 0, ...sheetCell },
    sourceSize: sheetCell,
    atlasSize: { w: 128, h: 384 },
    rotated: false,
    trimmed: false,
  })));
const sheetDirectionPreviews = [directionPreviews[0], directionPreviews[1], directionPreviews[3], directionPreviews[2]];
// Align the walk sheet to the idle sheet using one correction per direction.
// Keep the up-and-down motion drawn into individual frames.
const walkSheetOffsets = [
  { x: 1, down: 1 }, // back
  { x: 1, down: 0 }, // front
  { x: 0, down: 3 }, // right
  { x: 0, down: 4 }, // left
];
const idleCycleFrames = 4;

export const setupPlayerAppearanceSystem: LabModule['setup'] = context => {
  const config = context.config;
  const appearance: PlayerAppearanceConfig = config ? config.register(moduleId, {
    'foot-offset-x': offsetField,
    'foot-offset-z': offsetField,
    'idle-fps': { defaultValue: defaultAnimationSpeeds['idle-fps'], valid: isAnimationFps },
    'walk-fps': { defaultValue: defaultAnimationSpeeds['walk-fps'], valid: isAnimationFps },
    'run-fps': { defaultValue: defaultAnimationSpeeds['run-fps'], valid: isAnimationFps },
    'preview-run': { defaultValue: defaultRunPreview['preview-run'], valid: value => typeof value === 'boolean' },
    'run-frame-parity': { defaultValue: defaultRunPreview['run-frame-parity'], valid: isRunFramePattern },
    'blink-min-cycles': { defaultValue: defaultBlinkRange['blink-min-cycles'], valid: isIdleCycleCount },
    'blink-max-cycles': { defaultValue: defaultBlinkRange['blink-max-cycles'], valid: isIdleCycleCount },
    'texture-sampling': {
      defaultValue: defaultSampling,
      valid: isTextureSampling,
    },
    'debug-directions': {
      defaultValue: false,
      valid: value => typeof value === 'boolean',
    },
    'debug-compare-atlases': {
      defaultValue: false,
      valid: value => typeof value === 'boolean',
    },
    'comparison-layout': {
      defaultValue: 'rows',
      valid: isComparisonLayout,
    },
    'world-height': {
      defaultValue: null,
      valid: value => value === null || (typeof value === 'number' && Number.isFinite(value) && value > 0),
    },
  }) as PlayerAppearanceConfig : {
    ...centeredOffsets, ...defaultBlinkRange, ...defaultAnimationSpeeds, ...defaultRunPreview,
    'world-height': null, 'texture-sampling': defaultSampling,
    'debug-directions': false, 'debug-compare-atlases': false, 'comparison-layout': 'rows',
  };

  function setBlinkRange(minimum: number, maximum: number) {
    const patch = { 'blink-min-cycles': minimum, 'blink-max-cycles': Math.max(minimum, maximum) };
    if (config) config.update(moduleId, patch);
    else Object.assign(appearance, patch);
  }
  setBlinkRange(appearance['blink-min-cycles'], appearance['blink-max-cycles']);
  const {
    debugDirections, samplingStatus, comparisonStatus, debugComparison, comparisonLayoutRow,
    comparisonLayout, sampling
  } = createPlayerAppearancePanel(context, appearance, config, setBlinkRange);

  const playerMemory = context.memory.acquire(DUNGEON_PLAYER_STATE_MEMORY);
  const spawnMemory = context.memory.acquire(DUNGEON_PLAYER_SPAWN_MEMORY);
  const overhead = context.services.get<DungeonOverheadViewService>(DUNGEON_OVERHEAD_VIEW_SERVICE_KEY);
  const playerCamera = context.services.get<DungeonPlayerCameraService>(DUNGEON_PLAYER_CAMERA_SERVICE_KEY);

  const root = new TransformNode('dungeon-player-appearance', context.scene);
  root.billboardMode = TransformNode.BILLBOARDMODE_ALL;
  root.setEnabled(false);

  function createSprite(path: string, name: string, region = frames.front) {
    const sprite = createAtlasSpritePlane(context.scene, path, 1, { deformation: false });
    sprite.mesh.name = name;
    sprite.mesh.parent = root;
    identifyStackMesh(sprite.mesh, DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID);
    sprite.mesh.isPickable = false;
    sprite.setFrameRegion(region);
    return sprite;
  }
  const defaultSprites = {
    idle: createSprite(animationPaths.idle, 'dungeon-player-sprite', sheetFrames[0][1]),
    walk: createSprite(animationPaths.walk, 'dungeon-player-sprite-walk', sheetFrames[0][1]),
  };
  defaultSprites.walk.mesh.setEnabled(false);
  let prescaledSprites: Partial<Record<Animation, ReturnType<typeof createSprite>>> = {};
  let cancelPrescale: (() => void)[] = [];
  let cancelComparisonPrescale: (() => void)[] = [];
  let prescaledComparisonPaths: (string | null)[] = [];
  let displayedSprite = defaultSprites.idle;
  let animation: Animation = 'idle';
  let animationFrame = 0;
  let animationLoadId: number | undefined;
  function chooseIdleCycles() {
    const minimum = appearance['blink-min-cycles'];
    const maximum = appearance['blink-max-cycles'];
    return minimum + Math.floor(Math.random() * (maximum - minimum + 1));
  }
  let idleCyclesBeforeBlink = chooseIdleCycles();
  let displayedHeight: number | undefined;
  let previewAtlas: string | undefined;
  let previewHeight: number | undefined;
  let previewSprites: ReturnType<typeof createSprite>[] = [];
  let comparisonPaths: readonly string[] = [];
  let comparisonHeight: number | undefined;
  let displayedComparisonLayout: ComparisonLayout | undefined;
  let comparisonSamplingFailed = false;
  let comparisonSprites: ReturnType<typeof createSprite>[] = [];

  function createPreview(path: string, name: string, region: SpriteFrameRegion) {
    const preview = createSprite(path, name, region);
    // 对比面片跟随屏幕方向，下方的面片需要显示在地板前。
    preview.surface.material.depthFunction = Constants.ALWAYS;
    preview.surface.material.disableDepthWrite = true;
    return preview;
  }

  function disposePreviews() {
    for (const preview of previewSprites) preview.dispose?.();
    previewSprites = [];
    previewAtlas = undefined;
    previewHeight = undefined;
  }

  function syncPreviews(path: string, height: number) {
    if (path !== previewAtlas) {
      disposePreviews();
      previewAtlas = path;
      previewSprites = sheetFrames[0].map(region =>
        createPreview(path, `dungeon-player-preview-${region.frameName}`, region));
    }
    if (height === previewHeight) return;
    previewHeight = height;
    const width = height * sheetCell.w / sheetCell.h;
    for (const [index, preview] of previewSprites.entries()) {
      const { x, y } = sheetDirectionPreviews[index];
      preview.setDisplayScale(height);
      preview.mesh.position.set(x * width * 1.2, height / 2 + y * height * 1.2, 0);
    }
  }

  function disposeComparison() {
    for (const preview of comparisonSprites) preview.dispose?.();
    comparisonSprites = [];
    comparisonPaths = [];
    comparisonHeight = undefined;
  }

  function syncComparison(height: number) {
    const scaled = prescaledComparisonPaths.filter(path => path !== null);
    const paths = scaled.length === comparisonAtlasPaths.length ? scaled : comparisonAtlasPaths;
    if (paths.some((path, index) => path !== comparisonPaths[index])) {
      disposeComparison();
      comparisonPaths = paths;
      comparisonSprites = paths.flatMap((path, row) => comparisonFrames.map(region => {
        const preview = createPreview(path, `dungeon-player-comparison-${row + 1}-${region.frameName}`, region);
        preview.mesh.setEnabled(false);
        return preview;
      }));
    }
    const layout = appearance['comparison-layout'];
    if (height !== comparisonHeight || layout !== displayedComparisonLayout) {
      comparisonHeight = height;
      displayedComparisonLayout = layout;
      const width = height * frameSize.w / frameSize.h;
      for (const [index, preview] of comparisonSprites.entries()) {
        const column = index % comparisonFrames.length;
        const row = Math.floor(index / comparisonFrames.length);
        preview.setDisplayScale(height);
        if (layout === 'crosses') {
          const { x, y } = directionPreviews.find(direction => direction.region === comparisonFrames[column])!;
          const center = appearance['debug-directions'] ? 3.6 : 2.5;
          const centerX = row === 2 ? 0 : (row === 0 ? -center : center);
          const centerY = row === 2 ? 0.5 + center : 0.5;
          preview.mesh.position.set(width * (centerX + x * 1.2), height * (centerY + y * 1.2), 0);
        } else {
          const startX = layout === 'left-rows' ? -2.5 - (comparisonFrames.length - 1) * 1.2 : 2.5;
          preview.mesh.position.set(width * (startX + column * 1.2), height * (0.5 + (1 - row) * 1.2), 0);
        }
      }
    }
    const ready = comparisonSprites.every(preview => preview.texture.isReady());
    for (const preview of comparisonSprites) preview.mesh.setEnabled(ready);
  }

  debugDirections.input.addEventListener('change', () => {
    const enabled = debugDirections.input.checked;
    if (config) config.update(moduleId, { 'debug-directions': enabled });
    else appearance['debug-directions'] = enabled;
    comparisonHeight = undefined;
    if (!enabled) disposePreviews();
  });

  function showSprite(sprite: ReturnType<typeof createSprite>) {
    if (sprite === displayedSprite) return;
    displayedSprite.mesh.setEnabled(false);
    sprite.mesh.setEnabled(true);
    displayedSprite = sprite;
    displayedHeight = undefined;
  }

  function releasePrescale() {
    cancelPrescale.forEach(cancel => cancel());
    cancelPrescale = [];
    for (const sprite of Object.values(prescaledSprites)) sprite.dispose?.();
    prescaledSprites = {};
  }

  function loadPrescaledAtlas(path: string, factor: number, onLoad: (url: string) => void, onError: () => void) {
    const image = new Image();
    const cancel = () => {
      image.onload = null;
      image.onerror = null;
    };
    image.onerror = () => { cancel(); onError(); };
    image.onload = () => {
      cancel();
      try {
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth * factor;
        canvas.height = image.naturalHeight * factor;
        const drawing = canvas.getContext('2d');
        if (!drawing) {
          onError();
          return;
        }
        drawing.imageSmoothingEnabled = false;
        drawing.drawImage(image, 0, 0, canvas.width, canvas.height);
        // 整张图集等比放大，方向帧的 UV 比例与面片尺寸沿用原值。
        onLoad(canvas.toDataURL('image/png'));
      } catch {
        onError();
      }
    };
    image.src = resolveAppAssetUrl(path);
    return cancel;
  }

  function loadPrescaledSprite(factor: number) {
    const onError = () => {
      samplingStatus.textContent = '预放大贴图加载失败，当前使用默认三线性。';
      samplingStatus.hidden = false;
    };
    cancelPrescale = (['idle', 'walk'] as const).map(kind =>
      loadPrescaledAtlas(animationPaths[kind], factor, url => {
        const sprite = createSprite(url, `dungeon-player-sprite-${kind}-prescaled`, sheetFrames[0][1]);
        sprite.mesh.setEnabled(false);
        prescaledSprites[kind] = sprite;
      }, onError));
  }

  function syncComparisonStatus() {
    const legend = appearance['comparison-layout'] === 'crosses'
      ? '左：主角1 · 右：主角2 · 上：主角3。每组上背、下正，左右对应侧向。'
      : '从上到下：主角1、主角2、主角3。从左到右：正、背、左、右。';
    comparisonStatus.textContent = comparisonSamplingFailed
      ? `${legend} 图集预放大失败，三组均使用默认三线性。` : legend;
  }

  function refreshComparisonSampling() {
    cancelComparisonPrescale.forEach(cancel => cancel());
    cancelComparisonPrescale = [];
    prescaledComparisonPaths = comparisonAtlasPaths.map(() => null);
    comparisonSamplingFailed = false;
    syncComparisonStatus();
    const value = appearance['texture-sampling'];
    if (appearance['debug-compare-atlases'] && value !== defaultSampling) {
      cancelComparisonPrescale = comparisonAtlasPaths.map((path, index) =>
        loadPrescaledAtlas(path, prescaleFactors[value], url => {
          prescaledComparisonPaths[index] = url;
        }, () => {
          comparisonSamplingFailed = true;
          syncComparisonStatus();
        }));
    }
  }

  debugComparison.input.addEventListener('change', () => {
    const enabled = debugComparison.input.checked;
    if (config) config.update(moduleId, { 'debug-compare-atlases': enabled });
    else appearance['debug-compare-atlases'] = enabled;
    comparisonLayoutRow.hidden = !enabled;
    comparisonStatus.hidden = !enabled;
    refreshComparisonSampling();
    if (!enabled) disposeComparison();
  });
  comparisonLayout.addEventListener('change', () => {
    const value = comparisonLayout.value;
    if (!isComparisonLayout(value)) return;
    if (config) config.update(moduleId, { 'comparison-layout': value });
    else appearance['comparison-layout'] = value;
    syncComparisonStatus();
  });

  sampling.addEventListener('change', () => {
    const value = sampling.value;
    if (!isTextureSampling(value)) return;
    if (config) config.update(moduleId, { 'texture-sampling': value });
    else appearance['texture-sampling'] = value;
    samplingStatus.hidden = true;
    showSprite(defaultSprites[animation]);
    releasePrescale();
    if (value !== defaultSampling) loadPrescaledSprite(prescaleFactors[value]);
    refreshComparisonSampling();
  });
  const initialSampling = appearance['texture-sampling'];
  if (initialSampling !== defaultSampling) loadPrescaledSprite(prescaleFactors[initialSampling]);
  refreshComparisonSampling();

  const stop = context.scheduler.register({
    id: 'sync-sprite', phase: 'presentation', order: 110, description: '同步玩家精灵的位置、朝向与动画',
    run(deltaSeconds) {
      const player = playerMemory.current;
      const spawn = spawnMemory.current;
      const camera = context.scene.activeCamera;
      if (!player || !spawn || player.loadId !== spawn.loadId || !camera
          || (playerCamera.bindingEnabled && playerCamera.mode === 'first-person')) {
        root.setEnabled(false);
        return;
      }

      const movement = player.playerMovement;
      const walking = movement && (movement.kind === 'move' || movement.kind === 'rollback') && !movement.positionCompleted;
      const nextAnimation = walking && defaultSprites.walk.texture.isReady() ? 'walk' : 'idle';
      if (animation !== nextAnimation || animationLoadId !== player.loadId) {
        animation = nextAnimation;
        animationFrame = 0;
        animationLoadId = player.loadId;
        if (animation === 'idle') idleCyclesBeforeBlink = chooseIdleCycles();
      }
      const prescaled = prescaledSprites[animation];
      const sprite = prescaled?.texture.isReady() ? prescaled : defaultSprites[animation];
      if (!sprite.texture.isReady()) {
        root.setEnabled(false);
        return;
      }
      showSprite(sprite);
      if (animation === 'idle') {
        while (animationFrame >= (idleCyclesBeforeBlink + 1) * idleCycleFrames) {
          animationFrame -= (idleCyclesBeforeBlink + 1) * idleCycleFrames;
          idleCyclesBeforeBlink = chooseIdleCycles();
        }
      }
      const step = Math.floor(animationFrame);
      const running = animation === 'walk' && appearance['preview-run'];
      const runRows = runFramePatterns[appearance['run-frame-parity']].rows;
      const row = running ? runRows[step % runRows.length]
        : animation === 'walk' ? step % sheetFrames.length
          : (step >= idleCyclesBeforeBlink * idleCycleFrames ? idleCycleFrames : 0) + step % idleCycleFrames;
      const speedKey = running ? 'run-fps' : animation === 'walk' ? 'walk-fps' : 'idle-fps';
      animationFrame += deltaSeconds * appearance[speedKey];

      const [tileWidth, tileHeight, tileDepth] = spawn.tileSize;
      const height = appearance['world-height'] ?? Math.min(tileWidth, tileDepth) * 0.75;
      if (height !== displayedHeight) {
        displayedHeight = height;
        sprite.setDisplayScale(height);
      }

      const [playerX, playerY, playerZ] = player.playerWorldPosition;
      const [x, y, z] = mapDungeonDisplayPosition(overhead.displayedView, [
        playerX + tileWidth * appearance['foot-offset-x'] / 100,
        playerY,
        playerZ + tileDepth * appearance['foot-offset-z'] / 100,
      ]);
      root.position.set(x, y + tileHeight / 2, z);

      // 图集方向以画面为准。把地图朝向投到相机的水平和垂直轴，再选最接近的一帧。
      const facing = getDungeonMovementDirectionVector(walking ? movement.targetFacing : player.playerFacing);
      const view = camera.getViewMatrix().m;
      const right = facing.x * view[0] + facing.y * view[8];
      const up = (facing.x * view[1] + facing.y * view[9]) / (Math.hypot(view[1], view[9]) || 1);
      const column = Math.abs(right) > Math.abs(up) ? (right > 0 ? 2 : 3) : (up > 0 ? 0 : 1);
      const region = sheetFrames[row][column];
      if (region !== sprite.getFrameRegion()) sprite.setFrameRegion(region);
      const offset = animation === 'walk' ? walkSheetOffsets[column] : undefined;
      const worldUnitsPerPixel = height / sheetCell.h;
      sprite.mesh.position.x = (offset?.x ?? 0) * worldUnitsPerPixel;
      sprite.mesh.position.y = height / 2 - (offset?.down ?? 0) * worldUnitsPerPixel;
      if (appearance['debug-directions']) {
        const idle = prescaledSprites.idle;
        const idlePath = idle?.texture.isReady() ? idle.texture.url : animationPaths.idle;
        if (idlePath) syncPreviews(idlePath, height);
      }
      if (appearance['debug-compare-atlases']) syncComparison(height);
      root.setEnabled(true);
    },
  });

  return () => {
    stop();
    disposePreviews();
    cancelComparisonPrescale.forEach(cancel => cancel());
    disposeComparison();
    releasePrescale();
    for (const sprite of Object.values(defaultSprites)) sprite.dispose?.();
    root.dispose();
  };
};
