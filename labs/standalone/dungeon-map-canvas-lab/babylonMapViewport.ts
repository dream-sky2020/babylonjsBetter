import {
  ArcRotateCamera,
  PointLight,
  SpotLight,
  Camera,
  Color4,
  Engine,
  Matrix,
  Scene,
  Vector3,
} from '@babylonjs/core';
import type { Inputs } from './DungeonMapCanvas3D';
import { indexViewport, locationPoint, type XY, type ViewportIndex } from './mapViewport';
import { createGizmos, type Drop, type Projection } from './mapGizmos';
import { logicGround } from './mapLogicScene';
import type { Navigation } from '@/core/ui/useDungeonViewport';
import type { ISceneEnvironmentComponent } from '@/core/entity/components/scene-environment.component';
import {
  DEFAULT_OVERHEAD_VIEW,
  resolveOverheadView,
  mapDungeonDisplayPosition,
  type DungeonOverheadViewConfig,
  type ResolvedDungeonView,
} from '@/core/dungeon-view/dungeonOverheadView';
import { resolveDungeonMapTileWorldLayout } from '@/core/scene/dungeonMapSceneLayout';

function layer(engine: Engine, name: string) {
  const scene = new Scene(engine);
  scene.detachControl();
  scene.skipPointerMovePicking = true;
  scene.animationsEnabled = false;
  scene.clearColor = new Color4(0.055, 0.08, 0.1, 1);
  const camera = new ArcRotateCamera(name, 0, 1, 20, Vector3.Zero(), scene);
  camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
  camera.minZ = 0.01;
  return { scene, camera };
}
function loadGame(engine: Engine, key: string, doc: Inputs['document']) {
  const view = layer(engine, '完整场景'),
    loader = new AbortController();
  const ready = import('./mapScenePreview').then((mod) => {
    loader.signal.throwIfAborted();
    return mod.loadPreview(view.scene, doc, loader.signal);
  });
  return {
    ...view,
    key,
    ready,
    dispose() {
      loader.abort();
      view.scene.dispose();
    },
  };
}
type Status = { setError: (s: string) => void; setLoading: (s: string) => void; setCached: (b: boolean) => void };
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
export function createMapViewport(
  canvas: HTMLCanvasElement,
  overlay: HTMLCanvasElement,
  initial: Inputs,
  status: Status,
) {
  const engine = new Engine(canvas, true, { preserveDrawingBuffer: false });
  const logic = layer(engine, '逻辑'),
    drawGrid = logicGround(logic.scene);
  const gizmos = createGizmos(overlay);
  let input = initial,
    index: ViewportIndex,
    game: ReturnType<typeof loadGame> | undefined;
  let update: AbortController | undefined,
    closed = false,
    frame = 0,
    expiry = 0;
  let view: ResolvedDungeonView | null = null,
    layout: ISceneEnvironmentComponent | undefined;
  let projection: Projection | undefined, drop: Drop | undefined;
  let x = 0,
    y = 0,
    size = 48,
    fit = true,
    alpha = Math.PI / 2 + 0.35,
    pitch = 1;
  const storageKey = 'dungeon-map:babylon:' + initial.viewportKey;
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');
    if (
      saved &&
      [saved.x, saved.y, saved.size, saved.alpha, saved.pitch].every(Number.isFinite) &&
      saved.size > 0
    ) {
      ({ x, y, size, alpha, pitch } = saved);
      fit = false;
    }
  } catch {
    /* Camera persistence is optional. */
  }
  function save() {
    try {
      if (fit) sessionStorage.removeItem(storageKey);
      else sessionStorage.setItem(storageKey, JSON.stringify({ x, y, size, alpha, pitch }));
    } catch {
      /* Storage can be restricted. */
    }
  }
  let sceneMessage = '',
    busy = false;
  let visibility: ((env: boolean, entities: boolean) => void) | undefined;
  let loaded: Inputs['document'] | undefined,
    loadedFlat = false;
  const active = () => (input.game && game ? game : logic);
  function request() {
    if (!frame && !closed && input.active) frame = requestAnimationFrame(render);
  }
  function release() {
    clearTimeout(expiry);
    expiry = 0;
    visibility = undefined;
    loaded = undefined;
    update?.abort();
    game?.dispose();
    game = undefined;
    busy = false;
    sceneMessage = '';
    status.setCached(false);
    status.setLoading('');
    status.setError('');
  }
  function refresh() {
    const doc = input.document;
    if (loaded === doc && loadedFlat === input.flat && game) {
      status.setLoading(busy ? '正在加载完整场景…' : '');
      status.setError(sceneMessage);
      return;
    }
    const binding = doc.components['scene-environment']?.find((c) => c.enabled !== false) as unknown as
      | ISceneEnvironmentComponent
      | undefined;
    const key = JSON.stringify(doc.components['scene-environment']);
    if (!binding) {
      release();
      layout = undefined;
      view = null;
      throw Error('请先在地图实体上配置并启用场景环境组件。');
    }
    if (game && key !== game.key) release();
    layout = binding;
    view = null;
    if (binding && input.flat) {
      const overhead = doc.components['dungeon-overhead-view']?.find((c) => c.enabled !== false);
      view = resolveOverheadView(
        (overhead as unknown as DungeonOverheadViewConfig) ?? DEFAULT_OVERHEAD_VIEW,
        binding.mapOffset,
        binding.tileSize,
      );
    }
    if (!game) {
      game = loadGame(engine, key, doc);
      status.setCached(true);
    }
    const current = game;
    loaded = doc;
    loadedFlat = input.flat;
    update?.abort();
    update = new AbortController();
    const { signal } = update;
    busy = true;
    sceneMessage = '';
    status.setError('');
    status.setLoading('正在加载完整场景…');
    void current.ready
      .then((sync) => {
        signal.throwIfAborted();
        return sync(doc, view, signal);
      })
      .then((result) => {
        if (!signal.aborted) {
          sceneMessage = result.message;
          visibility = result.visibility;
        }
      })
      .catch((e) => {
        if (!signal.aborted) sceneMessage = String(e);
      })
      .finally(() => {
        if (signal.aborted) return;
        busy = false;
        if (input.game) {
          status.setLoading('');
          status.setError(sceneMessage);
          request();
          current.scene.executeWhenReady(request);
        }
      });
  }
  function sync(next: Inputs) {
    const old = input,
      indexBeforeSync = index;
    input = next;
    const changed = old.document !== next.document;
    if (old.active !== next.active || old.game !== next.game || old.flat !== next.flat) {
      drag = undefined;
      drop = undefined;
      projection = undefined;
    }
    if (!next.active || !next.game) {
      if (game && !expiry)
        expiry = window.setTimeout(() => {
          expiry = 0;
          release();
        }, 60000);
      if (old.game || (old.active && !next.active)) {
        status.setLoading('');
        status.setError('');
      }
    } else {
      clearTimeout(expiry);
      expiry = 0;
    }
    if (!next.active) {
      if (old.active) save();
      return;
    }
    input.controls.navigate = navigate;
    if (
      !index ||
      index.grid !== next.document.grid ||
      changed ||
      !old.active ||
      old.edgeThicknessRatio !== next.edgeThicknessRatio ||
      old.sharedEdgeThicknessRatio !== next.sharedEdgeThicknessRatio
    )
      index = indexViewport(next.document, next.edgeThicknessRatio, next.sharedEdgeThicknessRatio);
    if (next.game && (!indexBeforeSync || changed || !old.active || !old.game || old.flat !== next.flat)) {
      try {
        refresh();
      } catch (e) {
        status.setError(String(e));
      }
    }
    request();
  }
  function render() {
    frame = 0;
    if (closed || !input.active || !canvas.clientWidth || !canvas.clientHeight) return;
    try {
      engine.resize();
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (overlay.width !== w || overlay.height !== h) {
        overlay.width = w;
        overlay.height = h;
      }
      const { scene, camera } = active(),
        { width, height } = index;
      const env = input.game ? layout : undefined;
      const tile = env && resolveDungeonMapTileWorldLayout(env, width, height, 0, 0);
      const origin = tile ? mapDungeonDisplayPosition(view, tile.center) : [0, 0, 0];
      if (tile) origin[1] += tile.size[1] / 2;
      const dx = env ? env.tileSpacing[0] * (view?.scaleX ?? 1) : 1,
        dz = env ? env.tileSpacing[1] * (view?.scaleZ ?? 1) : 1;
      const angle = input.flat ? Math.PI / 2 - ((view?.config.yawDeg ?? 0) * Math.PI) / 180 : alpha;
      const tilt = input.flat ? ((view?.config.pitchDeg ?? 45) * Math.PI) / 180 : pitch;
      if (fit) {
        x = (width - 1) / 2;
        y = (height - 1) / 2;
        const a = Math.abs(Math.sin(angle)),
          b = Math.abs(Math.cos(angle)),
          rows = height * Math.abs(dz / dx);
        size = Math.min(
          160,
          (0.9 * w) / (width * a + rows * b + 1),
          (0.9 * h) / ((width * b + rows * a) * Math.sin(tilt) + 1),
        );
      }
      input.controls.scale(size / input.cellSize);
      const world = (p: XY, lift = 0) =>
        new Vector3(origin[0] + p.x * dx, origin[1] + lift * dx, origin[2] + p.y * dz);
      camera.setTarget(world({ x, y }));
      camera.alpha = angle;
      camera.beta = Math.PI / 2 - tilt;
      camera.radius = Math.max(width * dx, height * Math.abs(dz), 100) * 1.6;
      camera.maxZ = camera.radius * 4;
      camera.orthoRight = (w * 0.5 * dx) / size;
      camera.orthoLeft = -camera.orthoRight;
      camera.orthoTop = (h * 0.5 * dx) / size;
      camera.orthoBottom = -camera.orthoTop;
      if (scene === logic.scene) drawGrid(input, size, index);
      else visibility?.(input.environment, input.visuals);
      engine.beginFrame();
      try {
        scene.render();
      } finally {
        engine.endFrame();
      }
      const viewport = camera.viewport.toGlobal(w, h);
      const screen = (p: XY, lift = 0) =>
        Vector3.Project(world(p, lift), Matrix.IdentityReadOnly, scene.getTransformMatrix(), viewport);
      // Orthographic projection is affine. Invert its two ground axes once per frame.
      const o = screen({ x, y }),
        u = screen({ x: x + 1, y }).subtract(o),
        v = screen({ x, y: y + 1 }).subtract(o),
        up = screen({ x, y }, 1).subtract(o);
      const det = u.x * v.y - u.y * v.x;
      if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return;
      projection = {
        size,
        project: (p, lift = 0) => ({
          x: o.x + u.x * (p.x - x) + v.x * (p.y - y) + up.x * lift,
          y: o.y + u.y * (p.x - x) + v.y * (p.y - y) + up.y * lift,
        }),
        ground: (p) => ({
          x: x + ((p.x - o.x) * v.y - (p.y - o.y) * v.x) / det,
          y: y + ((p.y - o.y) * u.x - (p.x - o.x) * u.y) / det,
        }),
      };
      const visible = gizmos.draw(input, index, projection, drop);
      if (input.game && input.lights) {
        const c = overlay.getContext('2d')!;
        c.save();
        c.lineWidth = 1.5;
        c.font = '11px system-ui';
        c.textAlign = 'left';
        for (const light of scene.lights) {
          if (!(light instanceof PointLight || light instanceof SpotLight) || !light.isEnabled()) continue;
          const p = Vector3.Project(
            light.getAbsolutePosition(),
            Matrix.IdentityReadOnly,
            scene.getTransformMatrix(),
            viewport,
          );
          c.fillStyle = light.diffuse.toHexString();
          c.strokeStyle = '#ffe09a';
          c.beginPath();
          c.arc(p.x, p.y, 5, 0, Math.PI * 2);
          c.fill();
          c.stroke();
          c.fillStyle = '#ffedbd';
          c.fillText(light.name, p.x + 8, p.y);
        }
        c.restore();
      }
      canvas.dataset.scene = input.game ? 'game' : 'logic';
      canvas.dataset.scenes = String(engine.scenes.length);
      if (input.stats) {
        const c = overlay.getContext('2d')!;
        c.fillStyle = '#0f172ae0';
        c.fillRect(8, h - 32, 310, 24);
        c.fillStyle = 'white';
        c.textAlign = 'left';
        c.fillText(
          '网格对象 ' + scene.meshes.length + ' · 标记 ' + visible + ' · 场景 ' + engine.scenes.length,
          16,
          h - 16,
        );
      }
      if (!scene.isReady() && !busy && !sceneMessage && !scene.onReadyObservable.hasObservers())
        scene.executeWhenReady(request);
    } catch (e) {
      status.setError(String(e));
    }
  }
  function zoom(value: number, at?: XY) {
    const factor = size / clamp(value, 0.001, input.cellSize * 16);
    if (at && projection) {
      const p = projection.ground(at);
      x += (p.x - x) * (1 - factor);
      y += (p.y - y) * (1 - factor);
    }
    size /= factor;
    fit = false;
    request();
  }
  function navigate(action: Navigation) {
    if (action === 'fit') fit = true;
    else if (action === 'focus' || action === 'locate') {
      const sel = input.selections[0],
        p =
          index.byId.get(input.selectedEntityId) ??
          (sel && locationPoint(sel, input.edgeThicknessRatio, input.sharedEdgeThicknessRatio));
      if (p) {
        x = p.x;
        y = p.y;
        fit = false;
        if (action === 'locate') size = Math.max(48, size);
      }
    } else
      zoom(typeof action === 'number' ? action * input.cellSize : action === 'in' ? size * 1.25 : size / 1.25);
    request();
  }
  function reset() {
    alpha = Math.PI / 2 + 0.35;
    pitch = 1;
    fit = true;
    request();
  }

  function hit(p: XY, models = false) {
    if (!projection) return;
    const icon = gizmos.hit(p, index, projection);
    if (icon) return icon;
    if (!models || !game || !input.game || busy) return;
    // Game meshes can extend far beyond the tile. Ray-pick only on clicks.
    let node = game.scene.pick(p.x, p.y, (mesh) => mesh.isVisible && mesh.isEnabled() && mesh.visibility > 0)
      ?.pickedMesh?.parent;
    while (node) {
      if (node.name.startsWith('visual-entity:')) {
        const marker = index.byId.get(node.name.slice('visual-entity:'.length));
        if (marker) {
          const tile = index.pick(projection.ground(p), 'tile');
          const offset =
            tile && index.coverage?.large.has(marker.id)
              ? index.coverage.layout(marker.id).find((c) => c.x === tile.x && c.y === tile.y)?.p
              : undefined;
          return { marker, offset };
        }
      }
      node = node.parent;
    }
  }
  type Drag = {
    pointer: number;
    button: number;
    start: XY;
    last: XY;
    entity: ReturnType<typeof hit>;
    moved: boolean;
  };
  let drag: Drag | undefined;
  const point = (event: MouseEvent) => ({ x: event.offsetX, y: event.offsetY });
  const listeners = new AbortController(),
    opts = { signal: listeners.signal };
  canvas.addEventListener('contextmenu', (e) => e.preventDefault(), opts);
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoom(size * Math.exp(-0.002 * clamp(e.deltaY, -300, 300)), point(e));
    },
    { ...opts, passive: false },
  );
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (!projection || drag) return;
      const p = point(e),
        entity = e.button === 0 && input.selectionMode !== 'map' ? hit(p, true) : undefined;
      drag = { start: p, last: p, entity, pointer: e.pointerId, button: e.button, moved: false };
      canvas.setPointerCapture(e.pointerId);
      if (entity) input.onEntitySelect(entity.marker.id, entity.marker.location);
      e.preventDefault();
    },
    opts,
  );
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (!projection) return;
      const p = point(e);
      if (!drag) {
        const m = hit(p)?.marker;
        canvas.title = m ? m.label + ' · ' + m.type + ' · ' + m.id : '';
        return;
      }
      if (drag.pointer !== e.pointerId) return;
      drag.moved ||= Math.hypot(p.x - drag.start.x, p.y - drag.start.y) > 4;
      if (!drag.moved) return;
      const { entity, last } = drag;
      if (entity) {
        const at = index.destination(projection.ground(p), entity.marker, entity.offset);
        drop = at ? { marker: entity.marker, at } : undefined;
      } else if (input.flat || drag.button !== 0) {
        const a = projection.ground(last),
          b = projection.ground(p);
        x += a.x - b.x;
        y += a.y - b.y;
        fit = false;
      } else {
        alpha -= (p.x - last.x) * 0.008;
        pitch = clamp(pitch + (p.y - last.y) * 0.006, 0.22, 1.55);
        fit = false;
      }
      drag.last = p;
      request();
    },
    opts,
  );
  function finish(e: PointerEvent) {
    if (!drag || drag.pointer !== e.pointerId) return;
    const { entity, button, moved } = drag;
    drag = undefined;
    drop = undefined;
    request();
    if (e.type !== 'pointerup' || button !== 0 || !projection) return;
    const p = projection.ground(point(e));
    if (entity && moved) {
      const to = index.destination(p, entity.marker, entity.offset);
      if (to) input.onEntityMove({ entityId: entity.marker.id, from: entity.marker.location, to, copy: e.altKey });
    } else if (!entity && !moved) {
      const loc = index.pick(p, input.selectionMode);
      const list = e.ctrlKey || e.shiftKey || e.metaKey ? input.selections : [];
      const same = (s: Inputs['selections'][number]) =>
        s.mode === loc?.mode && s.x === loc.x && s.y === loc.y && s.direction === loc.direction;
      input.onSelectionsChange(!loc ? [] : list.some(same) ? list.filter((s) => !same(s)) : [...list, loc]);
    }
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    canvas.addEventListener(type, finish, opts);
  window.addEventListener(
    'keydown',
    (e) => {
      if (
        !input.active ||
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        (e.target instanceof HTMLElement && e.target.closest('input,select,textarea,[contenteditable=true]'))
      )
        return;
      if (e.key.toLowerCase() === 'f') navigate(e.shiftKey ? 'fit' : 'focus');
      else if (e.key === '1') navigate(1);
      else return;
      e.preventDefault();
    },
    opts,
  );
  window.addEventListener('pagehide', save, opts);
  const observer = new ResizeObserver(request);
  observer.observe(canvas);
  engine.onContextRestoredObservable.add(request);
  return {
    sync,
    reset,
    release,
    retry() {
      release();
      try {
        refresh();
      } catch (e) {
        status.setError(String(e));
      }
      request();
    },
    dispose() {
      save();
      closed = true;
      observer.disconnect();
      listeners.abort();
      cancelAnimationFrame(frame);
      clearTimeout(expiry);
      update?.abort();
      game?.dispose();
      logic.scene.dispose();
      engine.dispose();
    },
  };
}
