import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {decode} from './timeline.js'
import {noise,randomCalls} from './effectRandom.js'
import {bindInputs,createEffectPlan} from './effectPlan.js'

const root=new URL('../../../config/skillEffects/演示示例/随机与噪声/',import.meta.url)
const demos=readdirSync(root).filter(f=>f.endsWith('.toml')).sort().map(f=>decode(readFileSync(new URL(f,root),'utf8')))

test('random values respect bounds, shuffle copies and point density is uniform by area',()=>{
  const call=randomCalls(123,undefined,{left:50000})
  const list=[1,2,3,4,5]
  assert.deepEqual(call('shuffle',[list]).sort(),list)
  assert.deepEqual(list,[1,2,3,4,5])
  assert.equal(call('randomBool',[0]),false)
  assert.equal(call('randomBool',[1]),true)
  assert.throws(()=>call('randomBool',[1.1]))
  assert.throws(()=>call('randomPick',[[]]))
  assert.throws(()=>call('randomInt',[2,1]))
  let mean=0
  const ints=new Set()
  for(let i=0;i<5000;i++){
    const u=call('random',[]),v=call('random',[-10,0])
    assert.ok(u>=0&&u<1&&v>=-10&&v<0)
    ints.add(call('randomInt',[-1,1]))
    const {x,y}=call('randomPoint',[10])
    assert.ok(x*x+y*y<=100)
    mean+=(x*x+y*y)/5000
  }
  assert.deepEqual([...ints].sort(),[-1,0,1])
  assert.ok(Math.abs(mean-50)<2)
})
test('input overrides and independent random rules',()=>{
  const defs={a:{type:'number',default:-1,random:'randomInt(1,10)'},b:{type:'boolean',random:'randomBool(1)'}}
  const a=bindInputs(defs,{},0).a
  assert.ok(a>0)
  assert.equal(bindInputs({b:defs.b,a:defs.a},{b:false},0).a,a)
  assert.deepEqual({...bindInputs(defs,{a:0,b:false})},{a:0,b:false})
  assert.throws(()=>bindInputs({a:{type:'number',random:'random(); random()'}}),/单个表达式/)
  assert.throws(()=>bindInputs(defs,{},-1),/种子/)
})
test('noise is continuous across lattice boundaries and independent of frame and draw order',()=>{
  for(const x of [-3,-1,0,1,100]){
    assert.ok(Math.abs(noise(8,x-1e-5)-noise(8,x+1e-5))<1e-8)
    assert.ok(Math.abs(noise(8,0.4,x-1e-5)-noise(8,0.4,x+1e-5))<1e-8)
  }
  const call=randomCalls(8,0,{left:100})
  call('random',[])
  assert.equal(call('noise',[0.8]),randomCalls(8,61,{left:100})('noise',[0.8]))
  assert.notEqual(noise(8,0.8),noise(9,0.8))
  assert.notEqual(noise(8,0.8),noise(8,0.8,0.7))
})
test('all examples reproduce after seeks and independent plan rebuilds',()=>{
  assert.equal(demos.length,5)
  function snapshot(doc,seed,scan){
    const plan=createEffectPlan(doc,{},{seed})
    return plan.clips.map(c=>{
      const at=c.frame+10
      if(scan)for(let i=c.frame;i<=at;i++)c.sample?.(i)
      const value=c.sample?.(at)
      c.sample?.(at+3)
      assert.deepEqual(c.sample?.(at),value)
      return [c.frame,c.x,c.y,c.scale,c.particleSeed,value]
    })
  }
  for(const doc of demos){
    const a=snapshot(doc,100,true)
    assert.deepEqual(a,snapshot(doc,100,false))
    assert.notDeepEqual(a,snapshot(doc,101,false))
  }
})
test('rain impacts align with flight endpoints and changing count never changes existing targets',()=>{
  const [rain]=demos
  const plan=createEffectPlan(rain,{count:4},{seed:123})
  assert.equal(plan.clips.length,8)
  const other=createEffectPlan(rain,{count:6},{seed:123})
  for(let i=0;i<4;i++){
    const ball=plan.clips[i],fire=plan.clips[i+4]
    const p=ball.sample(fire.frame)
    assert.equal(p.x,fire.x)
    assert.ok(Math.abs(p.y-p.scale*1.35-fire.y)<1e-8)
    assert.deepEqual(p,other.clips[i].sample(fire.frame))
  }
})
test('frame random varies but is stable per frame and per instance',()=>{
  const {clips}=createEffectPlan(demos[4],{jitter:true},{seed:123})
  assert.notEqual(clips[0].sample(10).x,clips[0].sample(11).x)
  assert.notEqual(clips[0].sample(10).x-clips[0].x,clips[1].sample(10).x-clips[1].x)
  assert.notEqual(clips[0].particleSeed,clips[1].particleSeed)
})
