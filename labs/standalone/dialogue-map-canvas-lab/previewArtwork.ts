import type { DialogueEditorDocument, DialogueVisuals, DialogueIllustration, DialogueCharacterArt } from '../../../core/dialogue-map/dialogueMap.types.ts';
import { difference,merge } from '../../../core/dialogue-visuals/layout.ts';
import { applyDialogueVisuals, type DialogueVisualFrame } from '../../../core/dialogue-map/dialogueVisuals.ts';
import type { DialogueVisualLayer } from '../../modules/shared/dialogue/dialogueVisualLayer';

export type Address = {nodeId:string; lineId:string};
export type WriteArt = (at:Address, visuals:DialogueVisuals) => void;
export type Art = DialogueCharacterArt | DialogueIllustration;
export type Scene = {
  frame: DialogueVisualFrame;
  current: Address;
  origins: Map<string,Address>;
};
export function lineAt(doc:DialogueEditorDocument, at:Address) {
  return doc.graph.nodes.get(at.nodeId)?.lines.get(at.lineId);
}

// Follow only the branches actually played. Rebuilding art never runs a game action.
export function composeScene(doc:DialogueEditorDocument, path:Address[]): Scene {
  const origins = new Map<string,Address>();
  let frame:DialogueVisualFrame = {revision:0,characters:{},illustration:null};
  for (const at of path) {
    const update = lineAt(doc,at)?.visuals;
    if (!update) continue;
    if (update.characters === null) for (const id of origins.keys()) { if (id) origins.delete(id); }
    for (const [id,patch] of Object.entries(update.characters ?? {})) {
      if (patch === null) origins.delete(id);
      else origins.set(id,at);
    }
    if (update.illustration) origins.set('',at);
    else if (update.illustration === null) origins.delete('');
    frame = applyDialogueVisuals(frame,update);
  }
  return {frame,origins,current:path[path.length-1]};
}

export function artworkPatch(scene:Scene, id:string, art:Art):DialogueVisuals {
  if (!id) return {illustration:art};
  const before = scene.frame.characters[id];
  const delta = difference(before,art);
  return {characters:{[id]:delta}};
}

export function mergeArt(previous:DialogueVisuals = {}, patch:DialogueVisuals):DialogueVisuals {
  if (patch.illustration) return {...previous,illustration:patch.illustration};
  const [id,fields] = Object.entries(patch.characters!)[0];
  return {...previous,characters:{...previous.characters,[id]:merge(previous.characters?.[id]??{},fields??{})}};
}

export function previewArtwork(doc:DialogueEditorDocument, layer:DialogueVisualLayer, change:(scene?:Scene)=>void, initial:Address[] = []) {
  let path:Address[] = [...initial], revision=0;
  let scene:Scene | undefined;
  const draw = (frame:DialogueVisualFrame) => layer.update({...frame,revision:++revision});
  const refresh = () => {
    scene=composeScene(doc,path);
    draw({...scene.frame,transition:undefined});
    change(scene);
  };
  return {
    ...layer,
    history:()=>path.slice(0,-1),
    update(frame:DialogueVisualFrame, location?:{nodeId:string; lineIndex:number}) {
      const node = location && doc.graph.nodes.get(location.nodeId);
      const lineId = location && node?.lineOrder[location.lineIndex];
      if (!lineId || !node) { draw(frame); change(); return; }
      const at={nodeId:node.id,lineId};
      const last=path.at(-1);
      if (last?.nodeId===at.nodeId && last.lineId===lineId) return;
      if (last && !lineAt(doc,last)?.visuals) path.pop();
      path.push(at);
      scene=composeScene(doc,path);
      draw({...scene.frame,transition:lineAt(doc,at)?.visuals?.transition});
      change(scene);
    },
    preview(id:string,art?:Art) {
      if (!scene) return;
      const frame=art ? applyDialogueVisuals(scene.frame,artworkPatch(scene,id,art)) : scene.frame;
      draw({...frame,transition:undefined});
    },
    refresh,
    dispose() { path=[]; scene=undefined; layer.dispose(); },
  };
}
