import { Matrix, Quaternion, Vector3 } from '@babylonjs/core';
import type { SceneEnvironmentModel } from '../../../core/scene/sceneEnvironment.types.ts';

export type ResizeAxis = 0 | 1 | 2;
export type ResizeBounds = { min: number[]; max: number[]; stride?: readonly number[] };
export type ResizeEdge = { axis: ResizeAxis; side: -1 | 1 };

export function resizeEdges(model: SceneEnvironmentModel, bounds: ResizeBounds): ResizeEdge[] {
  const result: ResizeEdge[] = [];
  for (const axis of [0, 1, 2] as const) {
    const available = model.array
      ? Math.abs(bounds.stride?.[axis] ?? 0) >= 1e-5
      : model.uvTile && axis !== 1 && bounds.max[axis] - bounds.min[axis] >= 1e-5;
    if (!available) continue;
    result.push({ axis, side: -1 }, { axis, side: 1 });
  }
  return result;
}

type Layout = NonNullable<SceneEnvironmentModel['array']>;
export function continuousSize(array: Layout) {
  return !!array.mode && !array.step && !array.gap;
}

// Counts remain integer instance budgets. Only the last interior row/column can be partial.
function changeSpan(array: Layout, axis: ResizeAxis, units: number, dragging = false) {
  const count: [number, number, number] = [...array.count];
  const tail: [number, number, number] = [...(array.tail ?? [1,1,1])];
  const limit = dragging ? Math.floor(1024 / count.reduce((p,n,i) => i === axis ? p : p*n, 1)) : Infinity;
  const before = count[axis] - 1 + tail[axis];
  if (continuousSize(array)) {
    const desired = before + units;
    if (!dragging && desired <= 2) throw new Error('尺寸必须大于两侧固定边框之和');
    const span = Math.min(limit, Math.max(2.000001, Number(desired.toFixed(8))));
    count[axis] = Math.ceil(span);
    tail[axis] = Number((span - count[axis] + 1).toFixed(8));
  } else {
    count[axis] = Math.max(array.mode ? 3 : 1, Math.min(limit, count[axis] + Math.round(units)));
  }
  const next: Layout = { ...array, count };
  if (tail.every(n => n === 1)) delete next.tail;
  else next.tail = tail;
  return { next, change: count[axis] - 1 + tail[axis] - before };
}

/** Distance is outward in the original model's local coordinates. Keep the opposite face stationary. */
export function resizeModel(model: SceneEnvironmentModel, bounds: ResizeBounds, { axis, side }: ResizeEdge, distance: number) {
  const next = { ...model };
  const scale = model.scaling ?? [1, 1, 1];
  const span = bounds.max[axis] - bounds.min[axis];
  let delta = 0, offset = 0, label = '';
  const { array } = model;
  if (array) {
    const stride = bounds.stride![axis];
    const result = changeSpan(array, axis, distance / Math.abs(stride), true);
    const { count } = result.next;
    delta = result.change * Math.abs(stride);
    const anchor = array.anchor ?? 'start';
    const centered = anchor === 'center' || (anchor === 'bottom' && axis !== 1);
    const anchoredAtMax = anchor === 'start' && stride < 0;
    offset = centered ? side * delta / 2 : (side === 1) === anchoredAtMax ? side * delta : 0;
    next.array = result.next;
    label = continuousSize(array) ? (array.mode === 'wall' ? '两端固定' : '四角固定')
      : (count[1] === 1 ? [count[0], count[2]] : count).join(' × ') + ' 格';
  } else if (model.uvTile && axis !== 1 && span >= 1e-5 && scale[axis]) {
    const unit = Math.abs(scale[axis]);
    const length = span * unit;
    const target = Math.max(Math.min(length, .001), length + distance * unit);
    const requested: (number | undefined)[] = [];
    requested[axis] = target;
    next.scaling = planModelSize(model, bounds, requested).next.scaling;
    delta = (target - length) / unit;
    // Compensate for the model pivot so the opposite edge stays fixed.
    offset = -(side === 1 ? bounds.min[axis] : bounds.max[axis]) * delta / span;
    label = axis === 0 ? '宽度' : '深度';
  }
  const shift = Vector3.Zero();
  shift[(['x','y','z'] as const)[axis]] = offset * scale[axis];
  const rotation = Matrix.FromQuaternionToRef(Quaternion.FromEulerAngles(...(model.rotation ?? [0,0,0] as const)), Matrix.Identity());
  const position = Vector3.FromArray(model.position).add(Vector3.TransformNormal(shift, rotation));
  next.position = [position.x, position.y, position.z];
  return { model: next, delta, label: label + '  ·  ' + 'XYZ'[axis] + ' ' + ((span + delta) * Math.abs(scale[axis])).toFixed(2) };
}

/** Local dimensions in parent units. Rotation and ancestor transforms are deliberately excluded. */
export function modelDimensions(model: SceneEnvironmentModel, bounds: ResizeBounds) {
  return bounds.min.map((min, i) => (bounds.max[i] - min) * Math.abs(model.scaling?.[i] ?? 1));
}

export function planModelSize(model: SceneEnvironmentModel, bounds: ResizeBounds, requested: readonly (number | undefined)[]) {
  const size = modelDimensions(model, bounds);
  const scaling: [number, number, number] = [...(model.scaling ?? [1,1,1])];
  const next = { ...model };
  for (const axis of [0,1,2] as const) {
    const target = requested[axis];
    if (target === undefined) continue;
    if (!Number.isFinite(target) || target <= 0) throw new Error('尺寸必须是大于零的有限数字');
    const current = size[axis];
    if (model.array) {
      const step = Math.abs((bounds.stride?.[axis] ?? 0) * scaling[axis]);
      if (step < 1e-6) throw new Error('该轴没有可用的阵列步长');
      const result = changeSpan(next.array!, axis, (target - current) / step);
      next.array = result.next;
      size[axis] = current + result.change * step;
    } else {
      if (current < 1e-6) throw new Error('该轴没有可调整的厚度');
      scaling[axis] = Number((scaling[axis] * target / current).toPrecision(12));
      size[axis] = target;
    }
  }
  if (next.array && next.array.count.reduce((p,n) => p*n, 1) > 1024) throw new Error('尺寸过大，阵列总数不能超过 1024 件');
  if (!model.array) next.scaling = scaling;
  return { next, size };
}
