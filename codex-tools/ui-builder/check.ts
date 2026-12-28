import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { uiPresetSources } from '../uiPreviewPresetStore.ts';
import { validateUI, type UiReport } from './validate.ts';

const args=process.argv.slice(2);
const json=args.includes('--json');
const strict=args.includes('--strict');
const keys=args.filter(a=>a!=='--json'&&a!=='--strict');
const reports:UiReport[]=[];

function failure(key:string,e:unknown){
  const report=validateUI(null,{expectedKey:key});
  report.issues=[{severity:'error',code:'read',message:String(e)}];
  reports.push(report);
}
try{
  const files=await uiPresetSources(fileURLToPath(new URL('../../config/uiPreviewPresets/',import.meta.url)));
  for(const key of keys.length?new Set(keys):files.keys()){
    try{
      const file=files.get(key);
      if(!file)throw Error('预设不存在 '+key);
      const raw:unknown=JSON.parse(await readFile(file,'utf8'));
      reports.push(validateUI(raw,{expectedKey:key}));
    }catch(e){failure(key,e)}
  }
}catch(e){failure('index',e)}

const issues=reports.flatMap(r=>r.issues);
const errors=issues.filter(i=>i.severity==='error').length;
const warnings=issues.length-errors;
const ok=errors===0&&(!strict||warnings===0);
if(json)console.log(JSON.stringify({ok,errors,warnings,reports},null,2));
else{
  for(const {presetKey,counts:c,issues} of reports){
    console.log(presetKey+' · '+c.nodes+' 节点（布局 '+c.layout+' 基础 '+c.basic+' 控件 '+c.control+' 专用 '+c.specialized+'）绑定 '+c.bindings+' 列表 '+c.lists);
    for(const i of issues)console.log('  '+[i.severity,i.code,i.nodeId,i.field,i.message].filter(Boolean).join(' · '));
  }
  console.log(reports.length+' 个预设，'+errors+' 个错误，'+warnings+' 条建议'+(strict?'（严格模式）':''));
}
if(!ok)process.exitCode=1;
