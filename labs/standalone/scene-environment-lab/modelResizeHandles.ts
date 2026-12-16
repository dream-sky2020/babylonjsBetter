import { Camera, Color3, MeshBuilder, PointerDragBehavior, Quaternion, StandardMaterial, Vector3, type Scene } from '@babylonjs/core';
import type { ModelEntity } from '../../../core/model/types/model.types.ts';
import type { SceneEnvironmentModel } from '../../../core/scene/sceneEnvironment.types.ts';
import { modelArrayStride } from '../../../core/scene/createModelArray.ts';
import { resizeEdges, resizeModel, type ResizeEdge } from './modelResize.ts';

/** Use only the entity's own meshes. Authored child objects must not change the handles. */
export function resizeBounds(entity: ModelEntity) {
  const inverse = entity.root.computeWorldMatrix(true).clone().invert();
  const min = new Vector3(Infinity, Infinity, Infinity), max = min.negate();
  for (const mesh of entity.meshes) {
    if (!mesh.getTotalVertices()) continue;
    const local = mesh.computeWorldMatrix(true).multiply(inverse);
    for (const point of mesh.getBoundingInfo().boundingBox.vectors) {
      Vector3.CheckExtends(Vector3.TransformCoordinates(point, local), min, max);
    }
  }
  return { min: min.asArray(), max: max.asArray(), stride: modelArrayStride(entity.root) };
}

/** Draw in the same Babylon utility scene as the standard transform gizmos. */
export function mountResizeHandles(layer: Scene, entity: ModelEntity, model: SceneEnvironmentModel,
  lockCamera: ((active: boolean) => void) | undefined, apply: (next: SceneEnvironmentModel) => void) {
  const root = entity.root, scene = root.getScene();
  const canvas = scene.getEngine().getRenderingCanvas()!;
  const bounds = resizeBounds(entity);
  const hint = document.createElement('output');
  hint.className = 'array-drag-readout';
  hint.hidden = true;
  canvas.parentElement!.append(hint);
  const material = (color: string) => {
    const mat = new StandardMaterial('array-axis', layer);
    mat.disableLighting = true;
    mat.emissiveColor = Color3.FromHexString(color);
    mat.backFaceCulling = false;
    return mat;
  };
  const palette = ['#ed2525','#29dc37','#285eff','#ffce46'].map(material);
  let active: { edge: ResizeEdge; behavior: PointerDragBehavior; distance: number } | undefined;
  let preview: ReturnType<typeof resizeModel> | undefined;
  const finish = (commit: boolean) => {
    if (!active) return;
    const result = preview, previous = active;
    active = preview = undefined;
    hint.hidden = true;
    lockCamera?.(false);
    if (!commit) previous.behavior.releaseDrag();
    if (commit && result?.delta) apply(result.model);
  };
  const cancel = () => finish(false);
  const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') cancel(); };
  const world = root.computeWorldMatrix(true);
  const handles = resizeEdges(model, bounds).map(edge => {
    const { axis, side } = edge;
    const unit = Vector3.Zero();
    unit[(['x','y','z'] as const)[axis]] = side;
    const outward = Vector3.TransformNormal(unit, world);
    const scale = outward.length();
    outward.normalize();
    const box = MeshBuilder.CreateBox('array-grip-' + axis + '-' + side, { size: 1 }, layer);
    const shaft = MeshBuilder.CreateCylinder('array-stem', { height: 2.5, diameter: .15, tessellation: 10 }, layer);
    shaft.parent = box;
    shaft.position.y = -1.65;
    const hit = MeshBuilder.CreateBox('array-hit', { size: 1.65 }, layer);
    hit.parent = box;
    hit.visibility = 0;
    box.rotationQuaternion = Quaternion.FromUnitVectorsToRef(Vector3.Up(), outward, Quaternion.Identity());
    const behavior = new PointerDragBehavior({ dragAxis: outward });
    behavior.moveAttached = false;
    behavior.detachCameraControls = false;
    behavior.useObjectOrientationForDragging = false;
    box.addBehavior(behavior);
    behavior.onDragStartObservable.add(() => {
      if (active || !scale) return;
      active = { edge, behavior, distance: 0 };
      lockCamera?.(true);
    });
    behavior.onDragObservable.add(({ dragDistance }) => {
      if (active?.edge !== edge) return;
      active.distance += dragDistance / scale;
      preview = resizeModel(model, bounds, edge, active.distance);
      hint.textContent = preview.label;
      hint.hidden = false;
    });
    behavior.onDragEndObservable.add(() => { if (active?.edge === edge) finish(true); });
    return { edge, box, shaft, hit, outward, scale };
  });
  const corners = Array.from({ length: 8 }, (_, mask) =>
    new Vector3(mask & 1 ? .5 : -.5, mask & 2 ? .5 : -.5, mask & 4 ? .5 : -.5));
  const lines = corners.flatMap((corner, i) => [1, 2, 4].filter(bit => !(i & bit)).map(bit => [corner, corners[i | bit]]));
  const wire = MeshBuilder.CreateLineSystem('array-preview', { lines }, layer);
  wire.isPickable = false;
  wire.color = Color3.FromHexString('#ffce46');
  wire.setEnabled(false);
  const draw = () => {
    const camera = scene.activeCamera;
    if (!camera || root.isDisposed()) return;
    const lo = [...bounds.min], hi = [...bounds.max];
    if (active && preview) {
      const { axis, side } = active.edge;
      (side < 0 ? lo : hi)[axis] += side * preview.delta;
    }
    const center = lo.map((n,i) => (n + hi[i]) / 2);
    wire.setEnabled(!!active && !!preview?.delta);
    if (wire.isEnabled()) {
      const local = Vector3.FromArray(hi).subtract(Vector3.FromArray(lo));
      wire.rotationQuaternion ??= Quaternion.Identity();
      world.decompose(wire.scaling, wire.rotationQuaternion);
      wire.scaling.multiplyInPlace(local);
      wire.position.copyFrom(Vector3.TransformCoordinates(Vector3.FromArray(center), world));
    }
    for (const { edge, box, hit, shaft, outward, scale } of handles) {
      const { axis, side } = edge;
      const point = [...center];
      point[axis] = (side < 0 ? lo : hi)[axis];
      const face = Vector3.TransformCoordinates(Vector3.FromArray(point), world);
      const height = camera.mode === Camera.ORTHOGRAPHIC_CAMERA
        ? Math.abs((camera.orthoTop ?? 1) - (camera.orthoBottom ?? -1))
        : 2 * Vector3.Distance(camera.globalPosition, face) * Math.tan(camera.fov / 2);
      const size = height * 10 / Math.max(canvas.clientHeight, 1);
      const visible = scale > 0 && Math.abs(Vector3.Dot(camera.getForwardRay().direction, outward)) < .998;
      box.setEnabled(visible);
      box.scaling.setAll(size);
      box.position.copyFrom(face).addInPlace(outward.scale(size * 2.9));
      const pointer = layer.meshUnderPointer;
      const hover = active ? active.edge === edge : pointer === box || pointer === hit || pointer === shaft;
      box.material = shaft.material = palette[hover ? 3 : axis];
    }
  };
  draw();
  const observer = layer.onBeforeRenderObservable.add(draw);
  window.addEventListener('keydown', escape);
  window.addEventListener('blur', cancel);
  canvas.addEventListener('pointercancel', cancel, true);
  return () => {
    cancel();
    window.removeEventListener('keydown', escape);
    window.removeEventListener('blur', cancel);
    canvas.removeEventListener('pointercancel', cancel, true);
    layer.onBeforeRenderObservable.remove(observer);
    handles.forEach(({box}) => box.dispose());
    wire.dispose(false, true);
    palette.forEach(mat => mat.dispose());
    hint.remove();
  };
}
