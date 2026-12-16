import { sliceModel } from './sliceModel.ts';
import { TransformNode, Vector3, type Scene } from '@babylonjs/core';
import type { ModelEntity } from '../model/types/model.types.ts';
import type { PreparedModelMaterials } from '../model/material/modelMaterialController.ts';
import type { SceneModelArray } from './sceneEnvironment.types.ts';

// Local displacement for adding one interior cell, independent of end caps and author scaling.
const strides = new WeakMap<TransformNode, readonly number[]>();
export const modelArrayStride = (root: TransformNode) => strides.get(root);

/** Measure once before the declaration or any ancestor applies its transform. */
export async function createModelArray(scene: Scene, array: SceneModelArray | undefined, create: (index: number, path?: string) => Promise<ModelEntity>): Promise<ModelEntity> {
  const first = await create(0);
  if (!array) return first;
  const cells = [first];
  const cellsParent = first.root.parent;
  const root = new TransformNode(`${first.root.name}:array`, scene);
  root.setEnabled(false);
  const dispose = () => {
    for (const cell of cells) cell.dispose();
    root.dispose();
  };
  try {
    if (array.mode === 'slice') {
      first.root.parent = root;
      strides.set(root, sliceModel(first, array));
      const { min, max } = first.root.getHierarchyBoundingVectors();
      if (array.anchor === 'corner') first.root.position.copyFrom(min.negate());
      if (array.anchor === 'bottom' || array.anchor === 'center') {
        first.root.position.copyFrom(Vector3.Center(min, max).negate());
        if (array.anchor === 'bottom') first.root.position.y = -min.y;
      }
    } else if (array.mode) {
      await layoutModules(array, cells, root, create);
    } else {
      first.root.parent = root;
      const { min, max } = first.root.getHierarchyBoundingVectors();
      const size = max.subtract(min).asArray();
      const step = array.count.map((count, axis) => {
        const distance = (array.step?.[axis] ?? size[axis]) + (array.gap?.[axis] ?? 0);
        if (count === 1) return Number.isFinite(distance) ? distance : 0;
        if (!Number.isFinite(distance) || distance === 0) throw new Error(`${first.root.name} 阵列 ${'XYZ'[axis]} 轴步长无效，请填写非零步长或间隙`);
        return distance;
      });
      strides.set(root, step);
      const origin = array.anchor === 'center' ? Vector3.Center(min, max).negate() : Vector3.Zero();
      if (array.anchor === 'center') origin.subtractInPlace(Vector3.FromArray(step.map((s, i) => s * (array.count[i] - 1) / 2)));
      if (array.anchor === 'corner' || array.anchor === 'bottom') {
        const extent = Vector3.FromArray(step.map((s, i) => s * (array.count[i] - 1)));
        if (array.anchor === 'bottom') origin.copyFrom(Vector3.Center(min, max).add(extent.scale(.5)).negate());
        else origin.copyFrom(min.negate()).subtractInPlace(Vector3.Minimize(Vector3.Zero(), extent));
        origin.y = -min.y - Math.min(0, extent.y);
      }
      const [nx, ny, nz] = array.count;
      for (let i = 0; i < nx * ny * nz; i++) {
        const cell = i ? await create(i) : first;
        if (i) cells.push(cell);
        cell.root.parent = root;
        cell.root.position.set(i % nx * step[0], Math.floor(i / nx) % ny * step[1], Math.floor(i / (nx * ny)) * step[2]).addInPlace(origin);
      }
    }
    root.parent = cellsParent;
    root.setEnabled(true);
  } catch (error) { dispose(); throw error; }

  // Shader previews and material overrides must commit or roll back as one edit.
  const prepareMaterialBindings: ModelEntity['prepareMaterialBindings'] = async (...args) => {
    const edits: PreparedModelMaterials[] = [];
    const release = () => edits.forEach(edit => edit.dispose());
    const rollback = () => { for (let i = edits.length - 1; i >= 0; i--) edits[i].rollback(); };
    try { for (const cell of cells) edits.push(await cell.prepareMaterialBindings(...args)); }
    catch (error) { release(); throw error; }
    return {
      validate: () => edits.forEach(edit => edit.validate()),
      commit() { try { edits.forEach(edit => edit.commit()); } catch (error) { rollback(); throw error; } },
      rollback, finalize: () => edits.forEach(edit => edit.finalize()), dispose: release,
    };
  };
  return {
    ...first, root, dispose, prepareMaterialBindings,
    // A material edit can replace hardware instances with independent meshes.
    get meshes() { return cells.flatMap(cell => cell.meshes); },
    transformNodes: cells.flatMap(cell => [cell.root, ...cell.transformNodes]),
    skeletons: cells.flatMap(cell => cell.skeletons),
    animationGroups: cells.flatMap(cell => cell.animationGroups),
    playAnimation: (...args) => cells.map(cell => cell.playAnimation(...args))[0],
    stopAnimations: () => cells.forEach(cell => cell.stopAnimations()),
    async updateMaterialBindings(...args) {
      const edit = await prepareMaterialBindings(...args);
      try { edit.validate(); edit.commit(); edit.finalize(); } finally { edit.dispose(); }
    },
  };
}

// Measure each distinct part before positioning it. Keep end caps and corners
// at their native dimensions even when the repeated middle has a different size.
async function layoutModules(array: SceneModelArray, cells: ModelEntity[], root: TransformNode,
  create: (index: number, path?: string) => Promise<ModelEntity>) {
  const [nx, , nz] = array.count;
  const widths = Array<number>(nx).fill(0), depths = Array<number>(nz).fill(0);
  const bounds = new Map<string, { min: Vector3; max: Vector3 }>();
  const entries = [];
  const parts = array.parts ?? {};
  let usedCenter = false;
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    const side = x === 0 ? 'left' : x === nx - 1 ? 'right' : undefined;
    const row = nz === 1 ? undefined : z === 0 ? 'near' : z === nz - 1 ? 'far' : undefined;
    const corner = row && side ? row === 'near' ? side === 'left' ? 'nearLeft' : 'nearRight' : side === 'left' ? 'farLeft' : 'farRight' : undefined;
    const slot = corner ?? row ?? side;
    const path = slot && parts[slot];
    const useFirst = !slot && !usedCenter;
    const cell = useFirst ? cells[0] : await create(cells.length, path);
    if (useFirst) usedCenter = true;
    else cells.push(cell);
    cell.root.parent = root;
    const box = bounds.get(cell.sourcePath) ?? cell.root.getHierarchyBoundingVectors();
    bounds.set(cell.sourcePath, box);
    const size = box.max.subtract(box.min);
    widths[x] = Math.max(widths[x], size.x);
    depths[z] = Math.max(depths[z], size.z);
    entries.push({ cell, x, z, center: Vector3.Center(box.min, box.max), bottom: box.min.y });
  }
  const positions = (sizes: number[], axis: 0 | 2) => {
    const result = [0];
    for (let i = 1; i < sizes.length; i++) {
      const step = (array.step?.[axis] ?? (sizes[i - 1] + sizes[i]) / 2) + (array.gap?.[axis] ?? 0);
      if (!(step > 0)) throw new Error('模块中心间距须大于 0，请检查步长和间隙');
      result.push(result[i - 1] + step);
    }
    return result;
  };
  strides.set(root, [(array.step?.[0] ?? widths[1]) + (array.gap?.[0] ?? 0), 0,
    array.mode === 'nine' ? (array.step?.[2] ?? depths[1]) + (array.gap?.[2] ?? 0) : 0]);
  // Measure the full stride first, even when there is only one short middle cell.
  const fx = array.tail?.[0] ?? 1, fz = array.tail?.[2] ?? 1;
  widths[nx - 2] *= fx;
  if (nz > 1) depths[nz - 2] *= fz;
  const xs = positions(widths, 0), zs = positions(depths, 2);
  for (const { cell, x, z, center, bottom } of entries) {
    if (x === nx - 2) { cell.root.scaling.x *= fx; center.x *= fx; }
    if (z === nz - 2) { cell.root.scaling.z *= fz; center.z *= fz; }
    cell.root.position.set(xs[x] - center.x, -bottom, zs[z] - center.z);
  }
  const { min, max } = root.getHierarchyBoundingVectors();
  const pivot = array.anchor === 'corner' ? min : array.anchor === 'center' || array.anchor === 'bottom'
    ? Vector3.Center(min, max) : entries[0].cell.root.position.clone();
  if (array.anchor === 'bottom') pivot.y = min.y;
  for (const cell of cells) cell.root.position.subtractInPlace(pivot);
}
