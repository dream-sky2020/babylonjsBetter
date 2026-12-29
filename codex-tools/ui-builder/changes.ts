import { isDeepStrictEqual } from 'node:util';
import type { UiDocument } from '../../core/ui-document/uiDocument.types.ts';

type RecordValue = Record<string, unknown>;
const record = (value:unknown):value is RecordValue =>
  value!==null && typeof value==='object' && !Array.isArray(value);

export type UiChange = { path:string[]; before:unknown; after:unknown };

// Compare normalized snapshots but write only the changed paths into the
// source JSON. Omitted defaults and unknown editor extensions stay intact.
export function mergeChanges(raw:unknown,before:UiDocument,after:UiDocument){
  const changes:UiChange[]=[];
  function merge(original:unknown, a:unknown,b:unknown,path:string[]):unknown{
    if(isDeepStrictEqual(a,b))return original;
    if(record(a) && record(b) && (original===undefined || record(original))){
      const output:RecordValue=record(original)?{...original}:{};
      for(const key of new Set([...Object.keys(a),...Object.keys(b)])){
        const left=Object.hasOwn(a,key)?a[key]:undefined;
        const right=Object.hasOwn(b,key)?b[key]:undefined;
        if(isDeepStrictEqual(left,right))continue;
        const next=merge(Object.hasOwn(output,key)?output[key]:undefined,left,right,[...path,key]);
        if(next===undefined)delete output[key];
        else Object.defineProperty(output,key,{value:next,enumerable:true,writable:true,configurable:true});
      }
      return output;
    }
    changes.push({path,before:a,after:b});
    return b;
  }
  const result=merge(raw,before,after,[]);
  return {raw:result,changes};
}
