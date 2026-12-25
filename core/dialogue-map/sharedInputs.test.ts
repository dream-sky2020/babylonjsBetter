import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse, stringify } from 'smol-toml';
import { bindInputs, createEffectPlan } from '../../labs/standalone/skill-effect-editor-lab/effectPlan.js';
import { decode } from '../../labs/standalone/skill-effect-editor-lab/timeline.js';
import { inputTables, normalizeInputs } from '../inputs/definitions.js';
import { parseBindings, formatBindings } from './dialogueBindingsToml.ts';
import { bindDialogueInputs, readDialogueBinding, readDialogueData } from './dialogueInputs.ts';

const config = new URL('../../config/',import.meta.url);
const read = (path: string) => readFileSync(new URL(path,config),'utf8');
test('all shipped definitions are interchangeable, including structured defaults', () => {
  for (const file of readdirSync(new URL('dialogueMapPresets/',config))) {
    if (!file.endsWith('.json') || file === 'index.json') continue;
    const source = JSON.parse(read('dialogueMapPresets/' + file)).textVariables;
    const defs = parse(source).inputs;
    assert.deepEqual(normalizeInputs(defs),parseBindings(source),file);
    assert.deepEqual(parseBindings(stringify({inputs:inputTables(normalizeInputs(defs))})),parseBindings(source));
  }
  for (const file of readdirSync(new URL('skillEffects/',config),{recursive:true,encoding:'utf8'})) {
    if (!file.endsWith('.toml')) continue;
    const doc = decode(read('skillEffects/' + file.replaceAll('\\','/')));
    const bindings = parseBindings(stringify({inputs:doc.inputs ?? {}}));
    assert.deepEqual(parseBindings(formatBindings(bindings)),bindings,file);
    assert.ok(createEffectPlan(doc,{}, {preview:true}).clips.length > 0,file);
  }
});

test('same seed, explicit overrides and live shared reads in both runtimes', () => {
  const source = JSON.parse(read('dialogueMapPresets/parameter_score_demo.json')).textVariables;
  const doc = decode(read('skillEffects/演示示例/参数化/04 共享积分与骰子.toml'));
  assert.deepEqual(normalizeInputs(parse(source).inputs),normalizeInputs(doc.inputs));
  let score = 2;
  const supplied = {积分:{kind:'shared-variable', variableId:'score', valueType:'integer',read:()=>score}} as const;
  const bindings = parseBindings(source);
  for (const seed of [0,1,2,99,4294967295]) {
    const inputs = bindDialogueInputs(bindings,supplied,seed);
    const effect = bindInputs(doc.inputs,supplied,seed);
    assert.equal(inputs.骰子,effect.骰子);
    score++;
    assert.equal(readDialogueBinding(bindings.积分,'积分',inputs),score);
    assert.equal(effect.积分,score);
  }
  const fixed = {...supplied,骰子:0,倍率:1.25};
  assert.equal(bindDialogueInputs(bindings,fixed).骰子,0);
  assert.equal(bindInputs(doc.inputs,fixed).倍率,1.25);
  assert.throws(()=>bindInputs(doc.inputs,{积分:2}),/共享变量引用/);
  assert.throws(()=>bindDialogueInputs(bindings,{...fixed,骰子:0.2}),/integer/);
  doc.clips[0].updateScript = 'x = input.积分';
  const plan = createEffectPlan(doc,supplied);
  assert.equal(plan.clips[0].sample(0).x,score);
  score = 100;
  assert.equal(plan.clips[0].sample(1).x,100);
});

test('structured random values, memory paths and invalid declarations', () => {
  const source = `[inputs]
list = {type="json", random="shuffle([1,2,3])"}
tile = {key="player",path="pos.x"}
chance = {type="number",random="random(0,1)"}`;
  const bindings = parseBindings(source);
  const dialogue = bindDialogueInputs(bindings,{},9);
  const readMemory = (key: string,path: readonly string[]) => key+':'+path.join('.');
  const effect = bindInputs(parse(source).inputs,{},9,{readMemory});
  assert.deepEqual(effect.list,readDialogueData(dialogue,'list'));
  assert.equal(effect.tile,readDialogueBinding(bindings.tile,'tile',dialogue,readMemory));
  assert.equal(effect.chance,dialogue.chance);
  for (const spec of ['type="integer",ref=true,random="randomInt(1,2)"','type="string",random="1;2"','type="integer",default=1.5']) {
    assert.throws(()=>parseBindings('[inputs.x]\n' + spec));
  }
});
