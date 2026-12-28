import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { parseUiDocument } from '../../core/ui-document/uiDocument.ts';
import { mergeChanges } from './changes.ts';
import { createUiBuilder, editUiBuilder, type UiOptions } from '../../core/ui-document/builder/UiBuilder.ts';
import type { UiDocument } from '../../core/ui-document/uiDocument.types.ts';
import { openUiPresetFile, writeUiPreviewPresets } from '../uiPreviewPresetStore.ts';
import catalog from './component-catalog.json' with { type: 'json' };

import { validateUI, assertValidUI, type ValidationOptions } from './validate.ts';
export { validateUI, assertValidUI };
export type { UiIssue, UiReport, ValidationOptions } from './validate.ts';

export type ComponentType = keyof typeof catalog.components;
export type { NodeOptions, UiOptions } from '../../core/ui-document/builder/UiBuilder.ts';

export function createUI(presetKey:string, options:UiOptions={}) {
  const builder=createUiBuilder<ComponentType>(catalog.components,presetKey,options);
  return {...builder,validate:(opts?:ValidationOptions)=>validateUI(builder.build(),opts)};
}

const presets=fileURLToPath(new URL('../../config/uiPreviewPresets/',import.meta.url));

// A null baseline tells the existing editor store that this key must still be absent.
export async function saveNewUI(document:UiDocument, directory=presets){
  assertValidUI(validateUI(document));
  const key=document.presetKey;
  return writeUiPreviewPresets(directory,{[key]:document},{[key]:null});
}

export async function openUI(key:string,directory=presets){
  const file=await openUiPresetFile(directory,key);
  let raw:unknown=file.raw;
  let baseline=parseUiDocument(raw,key);
  const builder=editUiBuilder<ComponentType>(catalog.components,baseline);
  let saving=false;
  return {
    ...builder,
    validate:(opts?:ValidationOptions)=>validateUI(mergeChanges(raw,baseline,builder.build()).raw,opts),
    diff(){return structuredClone(mergeChanges(raw,baseline,builder.build()).changes)},
    async save(){
      if(saving)throw Error('当前预设正在保存');
      const next=builder.build();
      const patch=mergeChanges(raw,baseline,next);
      // Refuse lossy writes (e.g. NaN, undefined or non-JSON props) before touching disk.
      if(!isDeepStrictEqual(parseUiDocument(JSON.parse(JSON.stringify(patch.raw)),key),next))
        throw Error('变更无法无损保存为 UI Document JSON，本次未写入');
      if(!patch.changes.length)return 0;
      const previous=validateUI(raw,{expectedKey:key});
      // The same diagnostic on a new value is still a regression.
      previous.issues=previous.issues.filter(issue=>!patch.changes.some(({path})=>{
        if(!issue.nodeId||path[0]!=='nodes'||path[1]!==issue.nodeId)return false;
        if(path.length===2)return true;
        if(issue.code==='template')return path[2]==='props'&&path[3]?.startsWith('list');
        if(issue.code==='layout')return path[2]==='layout';
        if(issue.code==='scope'||issue.code.startsWith('binding'))return path[3]===issue.field;
        return (path[2]==='props'?path[3]:path[2])===issue.field;
      }));
      assertValidUI(validateUI(patch.raw,{expectedKey:key}),previous);
      saving=true;
      try{
        await file.commit(patch.raw);
        raw=patch.raw;
        baseline=next;
        return patch.changes.length;
      }finally{saving=false}
    },
  };
}
