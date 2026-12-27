import {createRenderFrame} from './renderDiagnostics.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {createEffectPass} from './renderPass.js'

function setup({unified=true,framebuffer=null,compatible=true}={}){
  const log=[]
  const noop=()=>{}
  const gl={
    FRAMEBUFFER_BINDING:1, isContextLost:()=>false,
    getParameter:key=>key===1?framebuffer:0,isEnabled:()=>false,
    depthMask:noop,depthFunc:noop,cullFace:noop,blendFuncSeparate:noop,
    blendEquationSeparate:noop,enable:noop,disable:noop,useProgram:noop,pixelStorei:noop,
    bindVertexArray:vao=>log.push(vao)
  }
  const states={
    isWebGL2VAOEnabled:true,effekseer_vao:'private',
    save:()=>log.push('save'),restore:()=>log.push('restore'),
    disableVAO:()=>log.push('default')
  }
  const fx={contextStates:compatible?states:undefined,
    setCameraMatrix:()=>log.push('camera'),setRestorationOfStatesFlag:value=>log.push(value)}
  const pass=createEffectPass({wipeCaches:()=>log.push('wipe')},gl,fx,unified)
  return {pass,states,log,gl}
}

test('空批次不访问状态，嵌套批次按顺序绘制且只保护一次',()=>{
  const {pass,states,log}=setup()
  pass.batch(()=>{})
  assert.deepEqual(log,[])
  pass.batch(()=>{
    pass.render(()=>{pass.begin();states.disableVAO()})
    pass.batch(()=>pass.render(()=>{pass.begin();log.push('second')}))
  })
  states.disableVAO()
  assert.deepEqual(log,['save',false,'camera','private','second',true,'wipe','restore','default'])
})

test('绘制中断后还原运行库与宿主，下一次单播放器绘制可独立执行',()=>{
  const {pass,states,log}=setup()
  assert.throws(()=>pass.batch(()=>pass.render(()=>{pass.begin();throw Error('draw')})),/draw/)
  states.disableVAO()
  pass.render(()=>{pass.begin();log.push('next')})
  assert.deepEqual(log,['save',false,'camera',true,'wipe','restore','default',
    'save',false,'camera','next',true,'wipe','restore'])
})

test('不兼容运行库、离屏目标和显式兼容模式继续逐实例绘制',()=>{
  for(const options of [{compatible:false},{framebuffer:{}},{unified:false}]){
    const {pass,log}=setup(options)
    const draw=()=>pass.render(()=>{pass.begin();log.push('draw')})
    pass.batch(()=>{draw();draw()})
    assert.deepEqual(log,['camera','draw','wipe','camera','draw','wipe'])
  }
})

test('空绘制不保存状态，不清缓存，首个可见片段只启动一次计时',()=>{
  for(const unified of [true,false]){
    const {pass,log}=setup({unified})
    const notify=()=>log.push('query')
    pass.batch(()=>pass.render(()=>{}),notify)
    pass.render(()=>{})
    assert.deepEqual(log,[])
    pass.batch(()=>{
      pass.render(()=>{})
      pass.render(()=>{pass.begin();pass.begin()})
      pass.render(()=>pass.begin())
    },notify)
    assert.equal(log[0],'query')
    assert.equal(log.filter(x=>x==='query').length,1)
    assert.equal(log.filter(x=>x==='wipe').length,unified?1:2)
  }
})

test('诊断计数限定在当前批次，异常后还原自有与继承的 GL 方法',()=>{
  const {pass,gl}=setup()
  const stats=createRenderFrame()
  let actual=0
  const draw=function(n){assert.equal(this,gl);actual+=n}
  Object.setPrototypeOf(gl,{drawArrays:draw})
  gl.drawElements=draw
  gl.drawArrays(1)
  const render=()=>pass.render(()=>{pass.begin();gl.drawArrays(1);gl.drawElements(2)})
  assert.throws(()=>pass.batch(()=>{render();render();throw Error('abort')},undefined,stats),/abort/)
  assert.equal(stats.calls,4)
  assert.equal(stats.saves,1)
  assert.equal(stats.wipes,1)
  assert.equal(gl.drawElements,draw)
  assert.equal(Object.hasOwn(gl,'drawArrays'),false)
  render()
  assert.equal(stats.calls,4)
  assert.equal(actual,10)
  assert.equal(pass.diagnostics,undefined)
})

test('GL 方法不可覆盖时撤销已安装的计数器，仍可正常绘制',()=>{
  const {pass,gl}=setup()
  const draw=()=>42
  gl.drawArrays=draw
  Object.defineProperty(gl,'drawElements',{value:draw})
  const stats=createRenderFrame()
  pass.batch(()=>pass.render(()=>{pass.begin();assert.equal(gl.drawElements(),42)}),undefined,stats)
  assert.equal(stats.callsAvailable,false)
  assert.equal(gl.drawArrays,draw)
  assert.equal(stats.wipes,1)
})
