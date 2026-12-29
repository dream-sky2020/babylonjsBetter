import test from 'node:test'
import assert from 'node:assert/strict'
import {edges, resizeFrame, presetSize, ratios, label} from './playerFrame.ts'

const start={width:1600,height:900}
test('eight handles preserve the opposite edges and leave the source intact',()=>{
  for(const edge of edges){
    const {size,x,y}=resizeFrame(start,edge,80,40,false,false)
    assert.equal(x,/[ew]/.test(edge)?40:0)
    assert.equal(y,/[ns]/.test(edge)?20:0)
    assert.equal(size.width,1600+(edge.includes('e')?80:edge.includes('w')?-80:0))
    assert.equal(size.height,900+(edge.includes('s')?40:edge.includes('n')?-40:0))
  }
  assert.deepEqual(start,{width:1600,height:900})
})
test('Alt anchors the center and Shift uses the original aspect ratio',()=>{
  assert.deepEqual(resizeFrame(start,'nw',80,45,true,true),{size:{width:1440,height:810},x:0,y:0})
  assert.deepEqual(resizeFrame(start,'s',0,-999,false,true).size,{width:320,height:180})
  assert.deepEqual(resizeFrame(start,'e',160,0,false,true).size,{width:1760,height:990})
})
test('preset sizes respect minimum dimensions and show their actual ratio',()=>{
  for(const key of ratios){
    const size=presetSize({width:320,height:180},key)
    assert.ok(size.width>=320 && size.height>=180)
    assert.ok(label(size).endsWith(key))
  }
})
