import { isEffectAction, effectParameterType } from '../skill-effect/actions.ts';
import type { DialogueEditorNode, DialogueMapAction, DialogueRuleCatalog, DialogueScalar, DialogueTextBindings } from './dialogueMap.types.ts';
import { compileDialogueFormula, evaluateDialogueValue, type DialogueFormula } from './dialogueFormula.ts';
import type { DialogueFlowInstruction } from '../dialogue-runtime/DialogueSession.ts';
import type { calculationContext } from './dialogueCalculation.ts';
import { validateDungeonMapAction } from '../entity/components/event.component.ts';
import { isDialogueTextVariableName } from './dialogueText.ts';

type Parameter = { field: string; formula: DialogueFormula; expected?: string; nullable?: boolean; event?: number; filter?: number };
export type ParameterPlan = Parameter[];
const fields: Record<DialogueMapAction['type'], string[]> = {
  message: ['text','durationSeconds'],
  'shared-variable': ['variableId','value','minimum'],
  'shared-variable-input': ['value','minimum'],
  'toml-input-add': ['amount','path'],
  'visual-state': ['targetEntityId','stateId','groupId','feedback'],
  'actor-teleport': ['targetEntityId','tileId'],
  'actor-move-step': ['targetEntityId','direction'],
  service: ['successMessage','parameters.*'],
};

export function actionFields(action: DialogueMapAction) {
  if (action.type === 'shared-variable' || action.type === 'shared-variable-input') {
    const op = action.variableOperation ?? 'set';
    return fields[action.type].filter(key => key === 'variableId' || op === 'add' || (op === 'set' && key === 'value'));
  }
  return fields[action.type];
}

function assignments(action: DialogueMapAction) {
  const script = action.parameterScript ?? '';
  if (typeof script !== 'string' || script.length > 16384) throw Error('动作参数需要 16384 字符以内的文本。');
  const result = new Map<string,string>();
  for (const line of script.split(/\r?\n/)) {
    if (!line.trim() || /^\s*(#|\/\/)/.test(line)) continue;
    const match = /^\s*([\p{L}\w.-]+)\s*=(?!=)\s*(.+?)\s*$/u.exec(line);
    if (!match) throw Error('动作参数需要 字段名 = 表达式');
    const [,key,source] = match;
    const service = action.type === 'service' && /^parameters\.[\p{L}\w-]{1,64}$/u.test(key)
      && !['__proto__','constructor','prototype'].includes(key.slice(11));
    if (!service && (!actionFields(action).includes(key) || key === 'parameters.*')) throw Error('不支持的动态字段 ' + key);
    if (result.has(key) || result.size >= 64) throw Error('动作参数重复或超过 64 个字段 ' + key);
    result.set(key,source);
  }
  return result;
}

function put(action: DialogueMapAction, field: string, value: DialogueScalar) {
  if (action.type === 'service' && field.startsWith('parameters.')) {
    action.parameters = { ...action.parameters, [field.slice(11)]: value };
  } else Object.assign(action, { [field]: value });
}

// Validate fixed fields before playback. Dynamic fields are validated again with their actual values.
export function actionForValidation(action: DialogueMapAction, bindings?: DialogueTextBindings) {
  if (!action.parameterScript) return action;
  const copy = structuredClone(action);
  for (const field of assignments(action).keys()) {
    const type = expectedType(action,field,bindings);
    put(copy,field,type === 'integer' || type === 'number' ? 1 : type === 'boolean' ? false :
      field === 'direction' || field === 'parameters.direction' ? 'north' : field === 'value' && !type ? 1 : 'dynamic');
  }
  return copy;
}
function expectedType(action: DialogueMapAction, field: string, bindings?: DialogueTextBindings) {
  if (field === 'amount' || field === 'minimum') return 'integer';
  if (field === 'durationSeconds') return 'number';
  if (field.startsWith('parameters.')) return action.type === 'service' && isEffectAction(action.commandId)
    ? effectParameterType(field.slice(11)) : undefined;
  if (field === 'value' && (action.type === 'shared-variable' || action.type === 'shared-variable-input')) {
    const binding = action.type === 'shared-variable-input' ? bindings?.[action.input] : undefined;
    return action.variableOperation === 'add' ? 'integer' : binding?.source === 'input' ? binding.valueType : undefined;
  }
  return 'string';
}

export function compileParameters(node: DialogueEditorNode, bindings: DialogueTextBindings, catalog?: DialogueRuleCatalog) {
  const result: ParameterPlan = [];
  function add(field: string, source: string, target: Omit<Parameter,'field'|'formula'>) {
    try {
      const formula = compileDialogueFormula(source,bindings,undefined,true);
      const expected = target.expected;
      const actual = formula.resultType;
      if (actual && expected && expected !== 'scalar' && actual !== (expected === 'integer' ? 'number' : expected)
        && !(target.nullable && actual === 'null')) throw Error('需要 ' + expected);
      result.push({field,formula,...target});
    } catch (e) { throw Error('参数 ' + field + ' ' + (e instanceof Error ? e.message : String(e))); }
  }
  if (node.kind === 'action' && node.action) {
    for (const [field,source] of assignments(node.action)) add(field,source,{expected:expectedType(node.action,field,bindings)});
  }
  if (node.kind === 'event') node.events.forEach((effect,event) => {
    const entry = catalog?.events.find(e => e.eventType === effect.eventType && e.version === effect.version);
    const schema = (key:string) => entry?.fields.find(f => f.name === key);
    if (node.mode === 'wait') node.wait.filters.forEach(({field,value,operator},filter) => {
      if (value.type === 'expression') add(field,value.source,{filter,
        expected:['eq','ne'].includes(operator) ? schema(field)?.valueType : 'number',
        nullable:['eq','ne'].includes(operator) && schema(field)?.nullable});
    });
    else for (const [field,value] of Object.entries(effect.payload ?? {})) {
      if (value.type === 'expression') add(field,value.source,{event,expected:schema(field)?.valueType,nullable:schema(field)?.nullable});
    }
  });
  return result;
}

export function resolveParameters(instruction: DialogueFlowInstruction, context: ReturnType<typeof calculationContext>) {
  if (!instruction.parameters?.length) return instruction;
  const copy = structuredClone(instruction);
  delete copy.parameters;
  for (const {field,formula,expected,nullable,event,filter} of instruction.parameters) {
    try {
      const value = evaluateDialogueValue(formula,context.read,context.call);
      if (!(value === null || typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value)))
        throw Error('需要标量，请指定字段或下标。');
      if (expected && expected !== 'scalar' && !(nullable && value === null)
        && (expected === 'integer' ? !Number.isSafeInteger(value) : (value === null ? 'null' : typeof value) !== expected))
        throw Error('需要 ' + expected);
      if (copy.kind === 'action') put(copy.action,field,value);
      else if (copy.kind === 'event') {
        if (copy.mode === 'wait') copy.wait.filters[filter!].value = {type:'literal',value};
        else copy.events[event!].payload![field] = {type:'literal',value};
      }
    } catch (e) { throw Error(instruction.id + ' 参数 ' + field + ' ' + (e instanceof Error ? e.message : String(e))); }
  }
  if (copy.kind === 'action') {
    const action = copy.action;
    delete action.parameterScript;
    if (action.type === 'toml-input-add') {
      if (!action.path.split('.').every(isDialogueTextVariableName) || !Number.isSafeInteger(action.amount)) throw Error('TOML 路径或整数增量无效');
    } else {
      const errors = validateDungeonMapAction(action.type === 'shared-variable-input'
        ? {...action,type:'shared-variable',variableId:'input'} : action);
      if (errors.length) throw Error(copy.id + ' ' + errors.join('，'));
    }
  }
  return copy;
}
