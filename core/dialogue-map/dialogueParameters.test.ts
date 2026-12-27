import { validateDungeonMapAction } from '../entity/components/event.component.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createDialogueEditorNode } from './dialogueMap.ts';
import { actionForValidation, compileParameters, resolveParameters } from './dialogueParameters.ts';
import { calculationContext } from './dialogueCalculation.ts';
import { createCalculationState } from './dialogueRandom.ts';
import { dialogueRuleCatalog } from '../../labs/modules/shared/dialogue/dialogueRuleCatalog.ts';

test('dynamic actions validate targets and scalar types before dispatch and leave the template unchanged', () => {
  const node = createDialogueEditorNode('grant',{x:0,y:0},'action');
  if (node.kind !== 'action') throw Error();
  node.action = {type:'service', commandId:'obstacle.set-active',parameters:{entityId:'rock'},
    parameterScript:'parameters.active = {flag}'};
  const bindings = {flag:{source:'input',kind:'value',local:true,valueType:'string',format:'json'}} as const;
  const contextState = createCalculationState(5);
  const context = calculationContext(contextState,node.id);
  contextState.locals.flag = false;
  const resolved = resolveParameters({id:node.id,kind:'action',action:node.action,routes:{},labels:{},
    parameters:compileParameters(node,bindings)},context);
  assert.ok(resolved.kind === 'action' && resolved.action.type === 'service');
  assert.deepEqual(resolved.action.parameters,{entityId:'rock',active:false});
  assert.deepEqual(node.action.parameters,{entityId:'rock'});
  node.action.parameterScript = 'parameters.__proto__ = true';
  assert.throws(() => compileParameters(node,bindings),/不支持/);
  node.action = {type:'toml-input-add',input:'stock',path:'count',amount:0,parameterScript:'amount = {flag}'};
  const template = {id:node.id,kind:'action' as const,action:node.action,routes:{},labels:{},parameters:compileParameters(node,bindings)};
  for (const value of [false,0.1,'2',{},undefined]) {
    contextState.locals.flag = value;
    assert.throws(() => resolveParameters(template,context),/amount/);
  }
  node.action.parameterScript = 'amount = 2\namount = 3';
  assert.throws(() => compileParameters(node,bindings),/重复/);
});

test('event expressions reject invalid types and missing variables without interpreting literal text', () => {
  const node = createDialogueEditorNode('send',{x:0,y:0},'event');
  if (node.kind !== 'event') throw Error();
  const payload = {questId:{type:'expression' as const,source:'1 + 2'}};
  node.events = [{type:'event',eventType:'dialogue.quest.accepted',version:1,payload}];
  assert.throws(() => compileParameters(node,{},dialogueRuleCatalog),/string/);
  payload.questId.source = '{未知}';
  assert.throws(() => compileParameters(node,{},dialogueRuleCatalog),/未声明/);
  node.events[0].payload = {questId:{type:'literal',value:'{未知}'}};
  assert.deepEqual(compileParameters(node,{},dialogueRuleCatalog),[]);
});

test('特效服务的动态倍速和等待选项在校验与执行时保持类型', () => {
  const node = createDialogueEditorNode('effect',{x:0,y:0},'action');
  if (node.kind !== 'action') throw Error();
  node.action = {type:'service', commandId:'skill-effect.play',parameters:{presetId:'demo_renew_guard'},
    parameterScript:'parameters.speed = 1 + 1\nparameters.waitForCompletion = true'};
  const copy = actionForValidation(node.action);
  assert.ok(copy.type === 'service');
  assert.deepEqual(validateDungeonMapAction(copy), []);
  const resolved = resolveParameters({id:node.id,kind:'action',action:node.action,routes:{},labels:{},
    parameters:compileParameters(node,{})},calculationContext(createCalculationState(5),node.id));
  assert.ok(resolved.kind === 'action' && resolved.action.type === 'service');
  assert.deepEqual(resolved.action.parameters,{presetId:'demo_renew_guard',speed:2,waitForCompletion:true});
  node.action.parameterScript = 'parameters.speed = false';
  assert.throws(() => compileParameters(node,{}), /speed/);
});
