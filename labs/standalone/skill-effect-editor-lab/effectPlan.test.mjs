import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {decode,encode} from './timeline.js'
import {bindInputs,createEffectPlan} from './effectPlan.js'

const folder=new URL('../../../config/skillEffects/演示示例/参数化/',import.meta.url)
const demo=n=>decode(readFileSync(new URL(readdirSync(folder).find(f=>f.startsWith(n)),folder),'utf8'))

test('named inputs replace entire roots, reject invalid types and preserve false',()=>{
  const defs={a:{format:'toml',default:'x = 42'},b:{type:'boolean',default:true},c:{format:'json',default:'[1]'}}
  assert.equal(bindInputs(defs).a.x,42)
  const result=bindInputs(defs,{a:'y=3',b:false,c:[]})
  assert.equal(result.a.x,undefined)
  assert.equal(result.a.y,3)
  assert.equal(result.b,false)
  assert.deepEqual(result.c,[])
  assert.throws(()=>bindInputs(defs,{a:'['}),/输入 a/)
  assert.throws(()=>bindInputs(defs,{b:0}),/boolean/)
})
test('sampled paths are independent of seek order and input mutation',()=>{
  const doc=demo('01'),raw=encode(doc)
  const positions=[[10,-5],[105,30]]
  const plan=createEffectPlan(doc,{positions})
  positions[1][0]=0
  assert.equal(plan.clips.length,4)
  const ball=plan.clips[1]
  assert.equal(ball.frame,7)
  assert.equal(ball.sample(48).x,105)
  assert.equal(ball.sample(7).y,220+24*1.35)
  assert.equal(ball.sample(48).y,30+24*1.35)
  assert.equal(plan.clips[3].frame,48)
  assert.equal(createEffectPlan(doc,{positions:[]}).clips.length,0)
  assert.equal(createEffectPlan(doc,{positions:Array(8).fill([0,1])}).length,210)
  assert.equal(encode(doc),raw)
  assert.equal(createEffectPlan(decode(raw)).clips.length,10)
})
test('damage and critical affect scale within bounds',()=>{
  const doc=demo('02')
  const scale=(damage,critical=false)=>createEffectPlan(doc,{damage,critical}).clips[0].scale
  assert.ok(scale(100)<scale(2500))
  assert.ok(scale(100,true)>scale(100))
  assert.equal(scale(999999),234)
  assert.equal(scale(-1),78*0.6)
})
test('multiple roots, helper functions and dynamic arrays',()=>{
  const doc=demo('03')
  const plan=createEffectPlan(doc,{caster:{x:5,y:7},result:'[[targets]]\nx=99\ny=13\ndamage=400'})
  assert.equal(plan.clips.length,2)
  assert.equal(plan.clips[0].sample(0).x,5)
  assert.equal(plan.clips[0].sample(41).x,99)
  assert.equal(plan.clips[1].scale,82)
})
test('limits, diagnostics, isolation and V1 support',()=>{
  const doc=demo('02'),clip=doc.clips[0]
  doc.clips.push({...clip,track:2,spawnScript:''})
  doc.tracks.effect.push(true)
  for(const source of ['for(;;){}','window.alert(1)','spawn({x:input.missing})','for(let i=0;i<300;i++)spawn()','input.damage=3','spawn({path:"x"})']){
    clip.spawnScript=source
    const errors=[]
    assert.equal(createEffectPlan(doc,{},msg=>errors.push(msg)).clips.length,1)
    assert.match(errors[0],/片段 1/)
  }
  clip.spawnScript='for (const n of [1,2,3]) { if(n>1) spawn({x:n}) }'
  assert.equal(createEffectPlan(doc).clips.length,3)
  const legacy=decode(readFileSync(new URL('../近战/交叉双斩.toml',folder),'utf8'))
  assert.equal(createEffectPlan(legacy).clips.length,2)
})
