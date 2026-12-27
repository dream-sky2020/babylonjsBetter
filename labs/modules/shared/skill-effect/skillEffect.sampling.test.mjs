import test from 'node:test'
import assert from 'node:assert/strict'
import {dragSamples, snapPoint, scatterPoint} from './skillEffect.sampling.ts'

test('拖动等距插值，转弯保留余量，大幅跳跃限制单次生成量',()=>{
  const a=dragSamples({x:0,y:0},{x:25,y:0},10,0)
  assert.deepEqual(a,{points:[{x:10,y:0},{x:20,y:0}],carried:5})
  const b=dragSamples({x:25,y:0},{x:25,y:16},10,a.carried)
  assert.deepEqual(b,{points:[{x:25,y:5},{x:25,y:15}],carried:1})
  const c=dragSamples({x:0,y:0},{x:2000,y:0},4,0)
  assert.equal(c.points.length,12)
  assert.equal(c.points.at(-1).x,2000)
})
test('网格以原点对齐，散布限制在指定半径内',()=>{
  const point=snapPoint({x:-29,y:47},16)
  assert.deepEqual(point,{x:-32,y:48})
  assert.equal(scatterPoint(point,0),point)
  for(let i=0;i<100;i++){
    const p=scatterPoint(point,32)
    assert.ok(Math.hypot(p.x-point.x,p.y-point.y)<=32)
  }
})
