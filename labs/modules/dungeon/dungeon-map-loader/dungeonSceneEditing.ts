import { LiveVisualInspector } from '@/core/scene-environment-editor/LiveVisualInspector';
import { Color3,Light,Mesh,StandardMaterial,HemisphericLight,DirectionalLight, PointLight, TransformNode } from '@babylonjs/core';
import { createElement } from 'react';
import type { TransformChannel } from '@/core/scene-editor/types';
import { orderedEnvironmentEntries } from '@/core/scene/sceneEnvironment.hierarchy';
import { readEnvironmentTransform, syncEnvironmentTransform } from '@/core/scene/sceneEnvironment.transforms';
import { syncGroundObject,syncGroundMaterial } from '@/core/scene/groundMaterial';
import { isGroundMaterialOnlyChange } from '@/core/scene-environment-editor/groundFields';
import { GroundInspector } from '@/core/scene-environment-editor/GroundInspector';
import { SceneDraft as DungeonSceneDraft } from '@/core/scene-environment-editor/sceneDraft';
import type { SceneEnvironmentInstance, SceneEnvironmentPreset } from '@/core/scene/sceneEnvironment.types';
import type { LabObject, LabObjectEditing, LabObjectHistory } from '@/labs/kit/objects/LabObjects';

export { DungeonSceneDraft };
export { validateSceneTransformOverrides, type SceneTransformOverrides } from '@/core/scene-environment-editor/sceneDraft';

/** One live instance binds to a persistent preset draft. Imported mesh children remain read-only. */
export function createDungeonSceneEditing(instance: SceneEnvironmentInstance, draft: DungeonSceneDraft, options: {
  canEdit(): boolean; canEditMaterial?(): boolean; changed(): void; display(preset: SceneEnvironmentPreset): void;
}) {
  const proxies = new Map<string, TransformNode>(), edits = new Map<string, LabObjectEditing>();
  let disposed = false;
  const canEditMaterial = () => !disposed && (options.canEditMaterial?.() ?? options.canEdit());
  const sync = (id?: string) => {
    if (disposed || instance.root.isDisposed()) return;
    for (const entry of orderedEnvironmentEntries(draft.preset)) if (!id || id === entry.id) {
      const live=instance.nodes.get(entry.id), def=entry.definition;
      if ('geometry' in def){
        if(def.geometry.primitive==='ground') syncGroundObject(instance, def);
        else if(live instanceof Mesh && live.material instanceof StandardMaterial)syncGroundMaterial(live.material,def);
      }else if('light' in def && live instanceof Light){
        live.diffuse=Color3.FromHexString(def.color);live.intensity=def.intensity;
        if(live instanceof HemisphericLight && def.light.primitive==='hemispheric')live.groundColor=Color3.FromHexString(def.light.groundColor);
        if(live instanceof PointLight && def.light.primitive==='point')live.range=def.light.range??Number.MAX_VALUE;
      }
      syncEnvironmentTransform(instance, entry.id, readEnvironmentTransform(draft.preset, entry.id), proxies.get(entry.id));
    }
    options.display(draft.preset);
  };
  const canStep = (direction: 'undo' | 'redo') => {
    const history = draft.history;
    const next = direction === 'undo' ? history.undoValue : history.redoValue;
    if (!next || !canEditMaterial()) return false;
    return options.canEdit() || isGroundMaterialOnlyChange(draft.preset, next[instance.presetKey] as SceneEnvironmentPreset);
  };
  const step = (direction: 'undo' | 'redo') => {
    if (!canStep(direction)) return;
    draft.history[direction]();
    if (options.canEdit()) sync();
    else for (const object of draft.preset.objects) syncGroundObject(instance, object);
    options.changed();
  };
  const history: LabObjectHistory = {
    label: `场景 · ${draft.preset.name}`, saveLabel: import.meta.env.DEV ? '保存场景预设' : '导出场景 JSON',
    canUndo: () => canStep('undo'),
    canRedo: () => canStep('redo'),
    dirty: () => draft.dirty,
    undo: () => step('undo'),
    redo: () => step('redo'),
    save: () => draft.save(),
  };
  for (const { id, definition } of orderedEnvironmentEntries(draft.preset)) {
    const node = instance.nodes.get(id); if (!node) continue;
    let target = node instanceof TransformNode ? node : undefined;
    if (node instanceof PointLight || node instanceof DirectionalLight) {
      target = new TransformNode(`editor:${instance.presetKey}:${id}`, node.getScene()); target.parent = node.parent;
      target.metadata = { labHelper: true }; proxies.set(id, target);
    }
    if (!target) continue;
    const channels: readonly TransformChannel[] = 'light' in definition ? ['position'] : ['position', 'rotation', 'scaling'];
    edits.set(id, { target, channels, minScale: .0001, history,
      canEdit: () => !disposed && options.canEdit(),
      sync: () => sync(id),
      preview: (_edit, value) => {
        if (node instanceof PointLight || node instanceof DirectionalLight) node.position.set(value.position.x, value.position.y, value.position.z);
      },
      commit(edit, value) { if (disposed || !options.canEdit()) throw new Error('当前场景不可编辑。'); draft.commit(id, edit.channel, value); sync(id); options.changed(); },
    });
  }
  const rootId = `${instance.presetKey}/scene`;
  const rootEdit: LabObjectEditing = { target: instance.root, channels: [], history, commit() {} };
  return {
    draft, sync,
    objects(): LabObject[] {
      if (disposed) return [];
      return [{ id: rootId, name: draft.preset.name, node: instance.root, kind: '场景', edit: rootEdit },
        ...orderedEnvironmentEntries(draft.preset).flatMap(({ id, definition }) => {
          const node = instance.nodes.get(id);
          return node ? [{ id: `${instance.presetKey}/${id}`, name: definition.name, node,
            renderInspector: 'geometry' in definition && definition.geometry.primitive === 'ground' ? (disabled: boolean) => {
              const preset = draft.preset;
              return createElement(GroundInspector, { id, instance, preset, disabled: disabled || !canEditMaterial(),
                write(next) {
                  if (!canEditMaterial() || draft.preset !== preset) throw new Error('场景已变化，请重新编辑。');
                  draft.write(next);
                  syncGroundObject(instance, draft.preset.objects.find(item => 'object:' + item.id === id)!);
                },
              });
            } : 'light' in definition || 'geometry' in definition ? (disabled:boolean)=>{
              const preset=draft.preset;
              return createElement(LiveVisualInspector,{id,preset,key:id+JSON.stringify(definition),disabled:disabled||!options.canEdit(),write(next){
                if(disposed||!options.canEdit()||draft.preset!==preset)throw Error('场景已变化，请重新编辑。');
                draft.write(next);sync(id);options.changed();
              }});
            }:undefined,
            parentId: definition.parentId ? `${instance.presetKey}/${definition.parentId}` : rootId,
            kind: id.startsWith('model:') ? '模型' : id.startsWith('light:') ? '灯光' : id.startsWith('object:') ? '几何体' : '节点', edit: edits.get(id) ?? ('light' in definition?{...rootEdit,target:node instanceof TransformNode?node:instance.root}:undefined) }] : [];
        })];
    },
    dispose() { disposed = true; proxies.forEach(proxy => proxy.dispose()); proxies.clear(); },
  };
}
