import { compileDialogueFormula, evaluateDialogueValue, type DialogueFormula } from './dialogueFormula.ts';
import { callDialogueFunction, type CalculationState, type CalculationTrace } from './dialogueRandom.ts';
import { readDataPointer } from './dialogueDataText.ts';
import { readDialogueBinding, readDialogueData, type DialogueInputs } from './dialogueInputs.ts';
import type { DialogueEditorDocument, DialogueTextBinding, DialogueTextBindings } from './dialogueMap.types.ts';

export type Assignment = { name: string; formula: DialogueFormula };
const assignment = /^([\p{L}_][\p{L}\p{N}_]{0,63})\s*=(?!=)\s*(.+)$/u;
const lines = (script: string) => script.split(/\r?\n/).map(s => s.trim().replace(/;$/, ''));
export function calculationBindings(document: DialogueEditorDocument): DialogueTextBindings {
  const result: DialogueTextBindings = Object.assign(Object.create(null), document.textVariables);
  for (const node of document.graph.nodes.values()) {
    if (node.kind !== 'calculate') continue;
    for (const line of lines(node.script)) {
      const name = assignment.exec(line)?.[1];
      if (name && !Object.hasOwn(result,name)) result[name] = { source:'input', kind:'value', valueType:'string', format:'json', local:true };
    }
  }
  return result;
}
export function compileCalculation(script: string, bindings: DialogueTextBindings): Assignment[] {
  if (script.length > 16384) throw Error('计算文本超过 16384 字符');
  const result: Assignment[] = [];
  lines(script).forEach((line,i) => {
    if (!line || line.startsWith('//') || line.startsWith('#')) return;
    const match = assignment.exec(line);
    if (!match) throw Error('第 '+(i+1)+' 行需要 变量名 = 表达式');
    const [,name,expr] = match, binding = bindings[name];
    if (binding?.source !== 'input' || !binding.local) throw Error('不能覆盖外部变量 '+name);
    try { result.push({ name, formula:compileDialogueFormula(expr,bindings,undefined,true) }); }
    catch (e) { throw Error('第 '+(i+1)+' 行 '+(e instanceof Error ? e.message : String(e))); }
  });
  if (!result.length || result.length > 64) throw Error('计算节点需要 1 到 64 行赋值');
  return result;
}

export function calculationContext(state: CalculationState, node: string, inputs?: DialogueInputs,
  memory?: Parameters<typeof readDialogueBinding>[3], trace?: (record:CalculationTrace)=>void) {
  const read = (binding: DialogueTextBinding,name: string) => {
    if (binding.source === 'input' && binding.local) return readDataPointer(state.locals,'/'+name.split('.').join('/'));
    if (binding.source === 'input' && binding.format) return readDialogueData(inputs,name);
    return readDialogueBinding(binding,name,inputs,memory);
  };
  const call = (name:string,args:unknown[]) => callDialogueFunction(state,name,args,(fn,value)=>{
    trace?.({node,name:fn,result:JSON.stringify(value).slice(0,160)});
  });
  return {read,call, execute(assignments:Assignment[]) {
    const before = state.cursor, previous = state.locals;
    state.locals = Object.assign(Object.create(null), previous);
    try {
      for (const {name,formula} of assignments) state.locals[name] = evaluateDialogueValue(formula,read,call);
    } catch (e) { state.cursor=before; state.locals=previous; throw e; }
  }};
}
