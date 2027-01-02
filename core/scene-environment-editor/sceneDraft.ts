import {environmentTarget,fieldValue,environmentFields,assign} from './sceneEnvironmentFields.ts';

import type { EditorTransform, TransformChannel } from '../scene-editor/types';
import { orderedEnvironmentEntries } from '../scene/sceneEnvironment.hierarchy';
import { readEnvironmentTransform, updateEnvironmentTransform } from '../scene/sceneEnvironment.transforms';
import { parseSceneEnvironmentPreset } from '../scene/sceneEnvironment.parser';
import type { SceneEnvironmentPreset } from '../scene/sceneEnvironment.types';
import { SceneEnvironmentDocument } from './SceneEnvironmentDocument';
import { editGround, readGround, type GroundFields } from './groundFields';

export function liveField(id:string,path:string){
  if(id.startsWith('light:'))return ['color','intensity','light.range','light.groundColor'].includes(path);
  return id.startsWith('object:')&&(path==='color'||['material.mode','material.alpha','material.backFaceCulling','material.emissiveColor','material.texture'].includes(path));
}

/** Existing v1 snapshots contain just the three transform channels. */
export type SceneTransformOverrides = Record<string, EditorTransform & { ground?: GroundFields; properties?:Record<string,unknown> }>;
export function validateSceneTransformOverrides(raw: unknown): SceneTransformOverrides {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('场景草稿必须是对象。');
  for (const [id, value] of Object.entries(raw)) {
    if (!/^(object|model|transform|light):.+/.test(id) || !value || typeof value !== 'object') throw new Error('场景变换对象 ID 无效。');
    for (const channel of ['position', 'rotation', 'scaling'] as const) {
      const vector = (value as EditorTransform)[channel];
      if (!vector || !['x', 'y', 'z'].every(axis => Number.isFinite(vector[axis as 'x']))) throw new Error('场景变换无效：' + id);
    }
    if('properties' in value && (!value.properties||typeof value.properties!=='object'||Array.isArray(value.properties)||Object.keys(value.properties).some(p=>!liveField(id,p))))throw Error('无效视觉属性 '+id);
    if ('ground' in value && (!value.ground || typeof value.ground !== 'object' || !id.startsWith('object:'))) throw new Error('地面草稿无效');
  }
  return structuredClone(raw) as SceneTransformOverrides;
}

const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function differences(base: SceneEnvironmentPreset, current: SceneEnvironmentPreset, onto = base) {
  const result: SceneTransformOverrides = {};
  for (const { id, definition } of orderedEnvironmentEntries(current)) {
    const before = readEnvironmentTransform(base, id);
    const after = readEnvironmentTransform(current, id);
    if (!equal(before, after)) {
      const value = readEnvironmentTransform(onto, id);
      for (const key of ['position', 'rotation', 'scaling'] as const) {
        if (!equal(before[key], after[key])) value[key] = after[key];
      }
      result[id] = value;
    }
    if ('light' in definition || ('geometry' in definition && definition.geometry.primitive !== 'ground')) {
      for(const f of environmentFields(current,id,[]).filter(f=>liveField(id,f.path))){
        const old=fieldValue(environmentTarget(base,id),f.path), value=fieldValue(environmentTarget(current,id),f.path);
        if(!equal(old,value)){
          const row=result[id]??=readEnvironmentTransform(onto,id);
          (row.properties??={})[f.path]=value??null;
        }
      }
    }
    if ('geometry' in definition && definition.geometry.primitive === 'ground') {
      const saved = readGround(base, id), edited = readGround(current, id);
      if (equal(saved, edited)) continue;
      const merged = readGround(onto, id);
      if (edited.color !== saved.color) merged.color = edited.color;
      if (!equal(edited.tiledTexture, saved.tiledTexture)) {
        if (edited.tiledTexture && saved.tiledTexture && merged.tiledTexture) {
          const texture = { ...merged.tiledTexture };
          for (const key of new Set([...Object.keys(saved.tiledTexture), ...Object.keys(edited.tiledTexture)])) {
            const field = key as keyof typeof texture;
            if (saved.tiledTexture[field] !== edited.tiledTexture[field]) Object.assign(texture, { [field]: edited.tiledTexture[field] });
          }
          merged.tiledTexture = texture;
        } else merged.tiledTexture = edited.tiledTexture;
      }
      (result[id] ??= readEnvironmentTransform(onto, id)).ground = merged;
    }
  }
  return result;
}

/** Single-preset adapter for hosts that load a resolved scene and store sparse snapshots. */
export class SceneDraft {
  readonly base: SceneEnvironmentPreset;
  readonly history: SceneEnvironmentDocument;
  private savedPreset: SceneEnvironmentPreset;
  private readonly changed: () => void;
  constructor(base: SceneEnvironmentPreset, changed: () => void, initial: SceneTransformOverrides = {}) {
    this.base = parseSceneEnvironmentPreset(structuredClone(base), base.presetKey);
    this.savedPreset = this.base;
    this.changed = changed;
    let preset = this.base;
    for (const [id, value] of Object.entries(validateSceneTransformOverrides(initial))) {
      if (!equal(readEnvironmentTransform(preset, id), { position: value.position, rotation: value.rotation, scaling: value.scaling })) {
        preset = updateEnvironmentTransform(preset, id, value);
      }
      if(value.properties){
        preset=structuredClone(preset);
        for(const [path,edited] of Object.entries(value.properties))assign(environmentTarget(preset,id),path.split('.'),edited??undefined);
      }
      if (value.ground) preset = editGround(preset, id, value.ground);
    }
    this.history = new SceneEnvironmentDocument({ [base.presetKey]: parseSceneEnvironmentPreset(preset, base.presetKey) }, changed);
  }
  get preset() { return this.history.value[this.base.presetKey] as SceneEnvironmentPreset; }
  get dirty() { return !equal(this.preset, this.savedPreset); }
  private readonly snapshots = new WeakMap<SceneEnvironmentPreset, SceneTransformOverrides>();
  snapshot() {
    const preset = this.preset;
    let snapshot = this.snapshots.get(preset);
    if (!snapshot) {
      snapshot = this.dirty || this.savedPreset !== this.base ? differences(this.base, preset) : {};
      this.snapshots.set(preset, snapshot);
    }
    return snapshot;
  }
  reload(base: SceneEnvironmentPreset) {
    return new SceneDraft(base, this.changed, this.dirty ? differences(this.savedPreset, this.preset, base) : {});
  }
  write(next: SceneEnvironmentPreset) {
    const prepared = this.history.prepare(next);
    this.history.set(prepared.library);
  }
  commit(id: string, channel: TransformChannel, value: EditorTransform) {
    const before = readEnvironmentTransform(this.preset, id);
    const next = { ...before, [channel]: structuredClone(value[channel]) };
    this.write(updateEnvironmentTransform(this.preset, id, next));
  }
  async save() {
    const saved = await this.history.saveScene(this.preset, this.savedPreset);
    if (saved) { this.savedPreset = saved; this.changed(); }
  }
}
