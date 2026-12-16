import { snapModelPosition } from './modelGrid.ts';
import { AbstractMesh, DirectionalLight, PointLight, Quaternion, TransformNode } from '@babylonjs/core';
import type { EditorTransform, SceneEditorAdapter, SceneEditorObject } from '../../../core/scene-editor/types.ts';
import type { SceneEnvironmentInstance, SceneEnvironmentPreset, SceneEnvironmentVector3 } from '@/core/scene/sceneEnvironment.types';
import { updateEnvironmentTransform } from '../../../core/scene/sceneEnvironment.transforms.ts';
export { updateEnvironmentTransform } from '../../../core/scene/sceneEnvironment.transforms.ts';
import { environmentNodeEntries, orderedEnvironmentEntries } from '../../../core/scene/sceneEnvironment.hierarchy.ts';
import { createEnvironmentMarkers } from './sceneEnvironmentMarkers.ts';
const tuple = (v: EditorTransform['position']): SceneEnvironmentVector3 => [v.x, v.y, v.z];
export type EnvironmentModelAssetProperties = {
  position: SceneEnvironmentVector3;
  rotation: SceneEnvironmentVector3;
  scaling: SceneEnvironmentVector3;
};
export function createEnvironmentAdapter(instance: SceneEnvironmentInstance, host: { read(): SceneEnvironmentPreset; write(value: SceneEnvironmentPreset): void; undo(): void; redo(): void }) {
  const markers = createEnvironmentMarkers(instance, host.read());
  const assetProperties = new Map((instance.models ?? []).map(({ definition, entity }) => [`model:${definition.id}`, entity.normalizationRoot]));
  const faceCounts = new Map<string, number>();
  const faces = (mesh: AbstractMesh) => Math.floor((mesh.getTotalIndices() || mesh.getTotalVertices()) / 3);
  // Read each model's OWN meshes once; authored children and editor markers are separate objects.
  for (const { definition, entity } of instance.models ?? []) {
    faceCounts.set(`model:${definition.id}`, entity.meshes.reduce((total, mesh) => total + faces(mesh), 0));
  }
  for (const definition of host.read().objects) {
    const id = `object:${definition.id}`, mesh = instance.groundMeshes?.get(id) ?? instance.nodes.get(id);
    if (mesh instanceof AbstractMesh) faceCounts.set(id, faces(mesh));
  }
  const proxies = new Map<string, TransformNode>();
  for (const [id, node] of instance.nodes) if (node instanceof PointLight || node instanceof DirectionalLight) {
    const proxy = new TransformNode(`editor:${id}`, node.getScene()); proxy.parent = node.parent; proxy.position.copyFrom(node.position); proxies.set(id, proxy);
  }
  const objects = (): SceneEditorObject[] => {
    const p = host.read();
    const entries = orderedEnvironmentEntries(p);
    const declared: SceneEditorObject[] = [
      { id: 'scene', name: '场景配置', channels: [], parentId: null, node: instance.root, description: '场景', icon: '▤', draggable: false, acceptsChildren: false },
      ...entries.flatMap(({ id, definition }): SceneEditorObject[] => {
        const node = instance.nodes.get(id); if (!node) return [];
        const target = proxies.get(id) ?? (node instanceof TransformNode ? node : undefined);
        const light = 'light' in definition ? definition.light : undefined;
        const role = 'role' in definition ? definition.role : undefined;
        const description = id.startsWith('transform:') ? ({ empty: '空节点', rig: 'Rig', socket: 'Socket 挂点' }[role ?? 'empty'])
          : light ? ({ hemispheric: '半球光', directional: '方向光', point: '点光' }[light.primitive])
            : 'modelPath' in definition ? (definition.array?.mode === 'wall' ? '三段墙' : definition.array?.mode === 'slice' ? '单模切片' : definition.array?.mode === 'nine' ? '九宫格' : definition.array ? '阵列' : '模型') : '几何体';
        return [{ id, name: definition.name, parentId: definition.parentId ?? null, node, target,
          draggable: true, acceptsChildren: !light, pickNodes: markers.markers.has(id) ? [markers.markers.get(id)!] : undefined,
          channels: light ? light.primitive === 'hemispheric' ? [] : ['position'] : ['position', 'rotation', 'scaling'],
          readonly: false, description, icon: light ? '☼' : id.startsWith('transform:') ? role === 'empty' || !role ? '◇' : '✧' : '⬡' }];
      }),
    ];
    // The authoring tree contains declarations only, never the imported render graph.
    return declared;
  };
  const sync = (id = 'scene') => {
    const p = host.read();
    const same = (v: { x: number; y: number; z: number }, tuple: readonly number[]) => v.x === tuple[0] && v.y === tuple[1] && v.z === tuple[2];
    for (const entry of environmentNodeEntries(p)) {
      if (id !== 'scene' && entry.id !== id) continue;
      const definition = entry.definition, node = instance.nodes.get(entry.id);
      const target = proxies.get(entry.id) ?? (node instanceof TransformNode ? node : undefined);
      if (!target) continue;
      if (!('light' in definition)) {
        const rotation = definition.rotation ?? [0, 0, 0]; const scale = 'scaling' in definition ? definition.scaling ?? [1, 1, 1] : [1, 1, 1];
        const quaternion = target.rotationQuaternion ? Quaternion.FromEulerAngles(rotation[0], rotation[1], rotation[2]) : undefined;
        const rotationMatches = quaternion ? target.rotationQuaternion!.equals(quaternion) : same(target.rotation, rotation);
        if (!same(target.position, definition.position) || !same(target.scaling, scale) || !rotationMatches) {
          target.position.set(...definition.position); target.rotation.set(rotation[0], rotation[1], rotation[2]); target.scaling.set(scale[0], scale[1], scale[2]);
          if (quaternion) target.rotationQuaternion!.copyFrom(quaternion);
          target.computeWorldMatrix(true);
        }
      }
      const light = 'light' in definition ? definition : undefined;
      if (light && light.light.primitive !== 'hemispheric') {
        const position = light.light.position ?? (light.light.primitive === 'directional' ? light.light.direction.map(v => -v) as unknown as SceneEnvironmentVector3 : [0, 0, 0] as const);
        if (!same(target.position, position)) target.position.set(...position);
        if (node instanceof PointLight || node instanceof DirectionalLight) if (!same(node.position, position)) node.position.copyFrom(target.position);
      }
    }
  };
  // Babylon applies incremental gizmo motion to the snapped node. Carry sub-cell movement across frames.
  const residual = new WeakMap<object, SceneEnvironmentVector3>();
  const adapter: SceneEditorAdapter = {
    objects, sync,
    preview(edit, value) {
      const node = instance.nodes.get(edit.id);
      if (edit.channel === 'position' && edit.id.startsWith('model:') && node instanceof TransformNode) {
        const grid = host.read().models.find(model => model.id === edit.id.slice(6))?.grid;
        if (grid) {
          const carry = residual.get(edit) ?? [0, 0, 0];
          const raw = tuple(value.position).map((n, i) => n + carry[i]) as [number, number, number];
          const snapped = snapModelPosition(raw, grid, edit.before && tuple(edit.before.position));
          if (edit.source === 'gizmo') residual.set(edit, [raw[0]-snapped[0], raw[1]-snapped[1], raw[2]-snapped[2]]);
          node.position.set(...snapped);
        }
      }
      if (node instanceof PointLight || node instanceof DirectionalLight) node.position.set(value.position.x, value.position.y, value.position.z); },
    commit(edit, value) { host.write(updateEnvironmentTransform(host.read(), edit.id, value)); },
    undo() { host.undo(); sync(); }, redo() { host.redo(); sync(); },
  };
  return {
    adapter, setMarkersVisible: markers.setVisible,
    refreshModel(id: string) {
      const entity = instance.models.find(item => item.definition.id === id)?.entity;
      if (!entity) return;
      assetProperties.set('model:' + id, entity.normalizationRoot);
      faceCounts.set('model:' + id, entity.meshes.reduce((total, mesh) => total + faces(mesh), 0));
    },
    faceCount: (id: string): number | undefined => faceCounts.get(id),
    modelAssetProperties(id: string): EnvironmentModelAssetProperties | undefined {
      const node = assetProperties.get(id);
      if (!node || node.isDisposed()) return undefined;
      return { position: tuple(node.position), rotation: tuple(node.rotationQuaternion?.toEulerAngles() ?? node.rotation), scaling: tuple(node.scaling) };
    },
    dispose: () => { markers.dispose(); proxies.forEach(p => p.dispose()); },
  };
}
