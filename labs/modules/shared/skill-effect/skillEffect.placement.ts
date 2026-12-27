import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { stage } from '@/core/skill-effect/projection.js';
import type { LabContext } from '@/labs/kit/labKit.types';

import { dragSamples, snapPoint, type Point } from './skillEffect.sampling';
import type { SkillEffectService, SkillEffectState } from './skillEffect.service';

export function mountPlacement(context: LabContext, panel: HTMLElement, api: SkillEffectService,
  play: (burst: boolean, batch?: string) => void, warn: (text: string) => void) {
  const field = (name: string) => panel.querySelector<HTMLInputElement>('[data-fx="' + name + '"]')!;
  const x = field('x'), y = field('y'), pick = field('pick');
  const mode = panel.querySelector<HTMLSelectElement>('[data-fx="mode"]')!;
  const snapEnabled = field('snap'), playButton = field('play');
  const layer = context.viewport.openHtmlLayer({ id: 'skill-effect-placement', mode: 'overlay', chrome: false,
    title: '特效测试位置', inputMode: 'passthrough', interactive: false });
  const root = document.createElement('div');
  root.className = 'fx-overlay';
  layer.content.append(root);
  function overlay(name: string) {
    const el = document.createElement('div');
    el.className = 'fx-' + name;
    root.append(el);
    return el;
  }
  const grid = overlay('gridlines'), axes = overlay('axes'), frame = overlay('frame');
  const markers = overlay('markers'), origin = overlay('origin'), cursor = overlay('cursor');
  const target = overlay('pick'), cross = field('cursor');
  const zoom = (w: number, h: number) => Math.min(w / stage.width, h / stage.height);
  let scale = 1, cellSize = 32, spacing = 64;
  let batch = 0;
  let active: number | undefined, timer: number | undefined;
  let last: Point | undefined, carried = 0, previous: Point | undefined;
  const lifetime = new AbortController();
  const { signal } = lifetime;

  function cancel() {
    window.clearInterval(timer);
    timer = undefined;
    const id = active;
    active = undefined;
    last = previous = undefined;
    carried = 0;
    if (id !== undefined && target.hasPointerCapture(id)) target.releasePointerCapture(id);
  }
  function position(el: HTMLElement, p: Point) {
    el.style.left = 'calc(50% + ' + p.x * scale + 'px)';
    el.style.top = 'calc(50% + ' + p.y * scale + 'px)';
  }
  function mark(rows: readonly SkillEffectState[]) {
    if (markers.hidden || panel.hidden) return;
    while (markers.childElementCount > rows.length) markers.lastElementChild!.remove();
    rows.forEach((row, i) => {
      let tag = markers.children.item(i) as HTMLElement | null;
      if (!tag) tag = markers.appendChild(document.createElement('span'));
      if (tag.textContent !== row.id) tag.textContent = row.id;
      position(tag, row);
    });
  }
  function numeric(key: string) {
    const input = field(key);
    return input.value && input.validity.valid ? input.valueAsNumber : Number(input.defaultValue);
  }
  function sync() {
    cancel();
    cursor.hidden = true;
    const hold = mode.value === 'hold', drag = mode.value === 'drag';
    field('interval').parentElement!.hidden = !hold;
    field('distance').parentElement!.hidden = !drag;
    field('hint').textContent = mode.value === 'fixed' ? '点击设置位置，再用「播放」测试。'
      : hold || drag ? '按住左键自动叠加，松开停止生成，不循环。' : 'Shift + 单击只定位。散布半径为 0 时不偏移。';
    target.hidden = !pick.checked;
    origin.hidden = !field('origin').checked;
    grid.hidden = !field('grid').checked;
    axes.hidden = !field('axes').checked;
    frame.hidden = !field('frame').checked;
    markers.hidden = !field('markers').checked;
    if (panel.hidden || (!cross.checked && [target, origin, grid, axes, frame, markers].every(el => el.hidden))) {
      if (layer.visible) layer.hide();
      return;
    }
    if (!layer.visible) layer.show();
    scale = zoom(root.clientWidth, root.clientHeight) || 1;
    cellSize = numeric('cell');
    spacing = numeric('distance');
    const cell = cellSize * scale;
    grid.style.backgroundSize = cell + 'px ' + cell + 'px';
    grid.style.backgroundPosition = 'calc(50% + ' + cell / 2 + 'px) calc(50% + ' + cell / 2 + 'px)';
    frame.style.width = stage.width * scale + 'px';
    frame.style.height = stage.height * scale + 'px';
    position(origin, { x: Number(x.value), y: Number(y.value) });
    if (!markers.hidden) mark(api.inspect().instances);
  }
  function place(px: number, py: number) {
    x.value = String(Math.round(px));
    y.value = String(Math.round(py));
    position(origin, { x: px, y: py });
  }
  function pointer(event: PointerEvent) {
    const rect = root.getBoundingClientRect();
    const px = event.clientX - rect.left, py = event.clientY - rect.top;
    if (px < 0 || py < 0 || px >= rect.width || py >= rect.height) return;
    return { x: (px - rect.width / 2) / scale, y: (py - rect.height / 2) / scale };
  }
  const snap = (point: Point) => snapPoint(point, snapEnabled.checked ? cellSize : 1);
  function blocked() {
    return panel.hidden || !pick.checked || document.hidden || context.scheduler.isPaused ||
      context.viewport.isBabylonRenderingPaused || playButton.disabled;
  }
  function emit(point: Point) {
    if (active === undefined || blocked()) return cancel();
    const p = snap(point);
    if (mode.value === 'drag' && previous?.x === p.x && previous.y === p.y) return;
    previous = p;
    place(p.x, p.y);
    play(true, '批次 ' + batch);
  }
  target.onpointerdown = event => {
    if (event.button !== 0 || !event.isPrimary || blocked()) return;
    event.preventDefault();
    event.stopPropagation();
    const point = pointer(event);
    if (!point) return;
    cancel();
    const p = snap(point);
    place(p.x, p.y);
    if (event.shiftKey || mode.value === 'fixed') return;
    if (mode.value === 'click') return play(false);
    batch++;
    active = event.pointerId;
    target.setPointerCapture(active);
    last = point;
    if (mode.value === 'hold') timer = window.setInterval(() => { if (last) emit(last); }, numeric('interval'));
    emit(point);
  };
  function move(event: PointerEvent) {
    if (!event.isPrimary || panel.hidden || (!cross.checked && active === undefined)) return;
    const point = pointer(event);
    cursor.hidden = !point || !cross.checked;
    if (point && !cursor.hidden) {
      const p = snap(point);
      const right = p.x * scale > root.clientWidth / 2 - 140;
      const bottom = p.y * scale > root.clientHeight / 2 - 45;
      position(cursor, p);
      cursor.textContent = 'X ' + p.x + '  Y ' + p.y;
      cursor.classList.toggle('fx-left', right);
      cursor.classList.toggle('fx-up', bottom);
    }
    if (event.pointerId !== active || !last) return;
    if (!point || !(event.buttons & 1) || blocked()) return cancel();
    trace(point);
  }
  function trace(point: Point) {
    if (last && mode.value === 'drag') {
      const path = dragSamples(last, point, spacing, carried);
      carried = path.carried;
      for (const sample of path.points) emit(sample);
    }
    if (active !== undefined) last = point;
  }
  function leave() { cursor.hidden = true; cancel(); }
  window.addEventListener('pointermove', move, { signal, capture: true });
  window.addEventListener('blur', leave, { signal });
  document.addEventListener('visibilitychange', leave, { signal });
  document.documentElement.addEventListener('pointerleave', leave, { signal });
  target.onpointerup = event => {
    if (event.pointerId !== active) return;
    const end = pointer(event);
    if (end && last && mode.value === 'drag') trace(end);
    cancel();
  };
  target.onpointercancel = target.onlostpointercapture = event => {
    if (event.pointerId === active) cancel();
  };
  field('center').onclick = () => place(0, 0);
  field('selected').onclick = () => {
    const node = context.objects?.getSelected()?.node;
    const camera = context.scene.activeCamera;
    if (!node || node.isDisposed() || !camera) return warn('请先在对象树中选中一个场景对象。');
    const w = context.engine.getRenderWidth(), h = context.engine.getRenderHeight();
    const p = Vector3.Project(Vector3.Zero(), node.computeWorldMatrix(true), context.scene.getTransformMatrix(),
      camera.viewport.toGlobal(w, h));
    if (p.z < 0 || p.z > 1 || p.x < 0 || p.x > w || p.y < 0 || p.y > h) return warn('选中对象不在画面内。');
    place((p.x - w / 2) / zoom(w, h), (p.y - h / 2) / zoom(w, h));
  };
  x.oninput = y.oninput = sync;
  for (const name of ['origin','pick','mode','cell','distance','interval','snap','grid','cursor','axes','markers','frame']) {
    field(name).onchange = () => {
      if (['cell','distance','interval'].includes(name)) field(name).value = String(numeric(name));
      sync();
    };
  }
  const resize = new ResizeObserver(sync);
  resize.observe(root);
  sync();
  return { sync, cancel, mark, dispose() { cancel(); lifetime.abort(); resize.disconnect(); layer.dispose(); } };
}
