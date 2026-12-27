import {createRenderFrame} from './renderDiagnostics.js'
import {createEffectPass} from './renderPass.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {acquireWebGLStateMirror} from './index.js'

const fields=['DEPTH_WRITEMASK','DEPTH_FUNC','CULL_FACE_MODE','BLEND_SRC_RGB','BLEND_DST_RGB',
  'BLEND_SRC_ALPHA','BLEND_DST_ALPHA','BLEND_EQUATION_RGB','BLEND_EQUATION_ALPHA']
const methods=['depthMask','depthFunc','cullFace','blendFunc','blendFuncSeparate','blendEquation','blendEquationSeparate']
function context(){
  const proto={}
  for(const name of methods){
    proto[name]=function(...args){
      if(!this.calls)throw new TypeError('receiver')
      this.calls.push([name,...args])
      return this.calls.length
    }
  }
  const gl=Object.assign(Object.create(proto),{
    canvas:new EventTarget(),lost:false,reads:0,calls:[],
    isContextLost(){return this.lost},
    getParameter(key){this.reads++;return this.initial[key]},
    getError(){throw Error('must preserve the host error queue')},
    ZERO:0,ONE:1,NEVER:512,LESS:513,LEQUAL:515,ALWAYS:519,FRONT:1028,BACK:1029,FRONT_AND_BACK:1032,
    SRC_ALPHA:770,ONE_MINUS_SRC_ALPHA:771,SRC_ALPHA_SATURATE:776,
    CONSTANT_COLOR:32769,CONSTANT_ALPHA:32771,FUNC_ADD:32774,MIN:32775,MAX:32776,
    FUNC_SUBTRACT:32778,FUNC_REVERSE_SUBTRACT:32779
  })
  for(const key of fields)gl[key]=key
  gl.initial=Object.fromEntries(fields.map((key,i)=>[key,[false,gl.LESS,gl.BACK,1,0,1,0,gl.FUNC_ADD,gl.FUNC_ADD][i]]))
  return gl
}

test('首次只读九项，七个写入入口同步更新，快照独立且热路径无额外读取',()=>{
  const gl=context()
  const mirror=acquireWebGLStateMirror(gl)
  assert.equal(gl.reads,9)
  const first=mirror.read()
  assert.deepEqual(first,gl.initial)
  assert.equal(gl.depthMask(1),1)
  gl.depthFunc(gl.LEQUAL)
  gl.cullFace(gl.FRONT)
  gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA)
  gl.blendEquation(gl.MIN)
  assert.deepEqual(mirror.read(),{DEPTH_WRITEMASK:true,DEPTH_FUNC:gl.LEQUAL,CULL_FACE_MODE:gl.FRONT,
    BLEND_SRC_RGB:770,BLEND_DST_RGB:771,BLEND_SRC_ALPHA:770,BLEND_DST_ALPHA:771,
    BLEND_EQUATION_RGB:gl.MIN,BLEND_EQUATION_ALPHA:gl.MIN})
  gl.blendFuncSeparate(1,0,770,771)
  gl.blendEquationSeparate(gl.FUNC_ADD,gl.MAX)
  const out={}
  for(let i=0;i<100;i++)assert.equal(mirror.read(out),out)
  assert.deepEqual([out.BLEND_SRC_RGB,out.BLEND_DST_RGB,out.BLEND_SRC_ALPHA,out.BLEND_DST_ALPHA],[1,0,770,771])
  assert.deepEqual([out.BLEND_EQUATION_RGB,out.BLEND_EQUATION_ALPHA],[gl.FUNC_ADD,gl.MAX])
  assert.equal(gl.reads,9)
  assert.deepEqual(first,gl.initial)
  assert.equal(gl.calls.length,7)
  assert.deepEqual(gl.calls[0],['depthMask',1])
  mirror.release()
})

test('同上下文共用，跨上下文隔离，最后释放还原原有属性描述符',()=>{
  const gl=context(),other=context()
  Object.defineProperty(gl,'depthMask',{value:gl.depthMask,writable:true,configurable:false})
  const original=Object.getOwnPropertyDescriptor(gl,'depthMask')
  const a=acquireWebGLStateMirror(gl),hook=gl.depthMask,b=acquireWebGLStateMirror(gl)
  assert.equal(gl.depthMask,hook)
  assert.equal(gl.reads,9)
  const c=acquireWebGLStateMirror(other)
  gl.depthMask(true)
  assert.equal(b.read().DEPTH_WRITEMASK,true)
  assert.equal(c.read().DEPTH_WRITEMASK,false)
  a.release();a.release()
  assert.equal(a.read(),null)
  assert.equal(gl.depthMask,hook)
  b.release();c.release()
  assert.deepEqual(Object.getOwnPropertyDescriptor(gl,'depthMask'),original)
  assert.equal(Object.hasOwn(gl,'blendFunc'),false)
})

test('安装失败回滚；后装的外部方法保持不变',()=>{
  const gl=context()
  Object.defineProperty(gl,'blendEquation',{value:gl.blendEquation})
  assert.equal(acquireWebGLStateMirror(gl),null)
  assert.equal(Object.hasOwn(gl,'depthMask'),false)
  const other=context()
  const mirror=acquireWebGLStateMirror(other)
  const replacement=()=>42
  other.blendFunc=replacement
  assert.equal(mirror.read(),null)
  assert.equal(mirror.resync(),false)
  mirror.release()
  assert.equal(other.blendFunc,replacement)
  assert.equal(Object.hasOwn(other,'depthFunc'),false)
})

test('上下文丢失、未知写入、无效枚举及冲突混合参数都需要重新同步',()=>{
  const gl=context(),mirror=acquireWebGLStateMirror(gl)
  gl.lost=true
  gl.canvas.dispatchEvent(new Event('webglcontextlost'))
  assert.equal(mirror.read(),null)
  assert.equal(mirror.resync(),false)
  gl.lost=false
  gl.canvas.dispatchEvent(new Event('webglcontextrestored'))
  assert.equal(mirror.read(),null)
  assert.equal(mirror.resync(),true)
  for(const action of [()=>gl.depthFunc(-1),()=>gl.cullFace(1),()=>gl.blendEquation(99),
    ()=>gl.blendFunc(gl.CONSTANT_COLOR,gl.CONSTANT_ALPHA),()=>mirror.invalidate()]){
    action()
    assert.equal(mirror.read(),null)
    assert.ok(mirror.resync())
    assert.deepEqual(mirror.read(),gl.initial)
  }
  mirror.release()
})

function fixture(){
  const gl=context()
  const noop=()=>{}
  const engine={wipeCaches:noop}
  const fx={contextStates:{isWebGL2VAOEnabled:true,effekseer_vao:{},save:noop,restore:noop,disableVAO:noop},
    setRestorationOfStatesFlag:noop,setCameraMatrix:noop}
  Object.assign(gl,{bindVertexArray:noop,enable:noop,disable:noop,isEnabled:()=>false,
    useProgram:noop,pixelStorei:noop,FRAMEBUFFER_BINDING:'framebuffer'})
  gl.initial.framebuffer=null
  return {gl,open:(enabled=true)=>createEffectPass(engine,gl,fx,true,enabled)}
}

test('共享渲染器各自保留批次前的快照，异常也恢复，最后释放才移除跟踪',()=>{
  const {gl,open}=fixture()
  const original=gl.depthMask
  const first=open(),second=open()
  const mirror=acquireWebGLStateMirror(gl)
  assert.equal(gl.reads,9)
  const before=mirror.read()
  assert.throws(()=>first.render(()=>{
    first.begin()
    gl.depthMask(true)
    gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA)
    const middle=mirror.read()
    second.render(()=>{
      second.begin()
      gl.depthMask(false)
      gl.blendFunc(gl.ZERO,gl.ONE)
    })
    assert.deepEqual(mirror.read(),middle)
    throw Error('interrupted')
  }),/interrupted/)
  assert.deepEqual(mirror.read(),before)
  assert.equal(gl.reads,9+2*4)
  mirror.release()
  first.dispose()
  assert.notEqual(gl.depthMask,original)
  second.dispose()
  assert.equal(gl.depthMask,original)
})

test('批次只读四项宿主状态，失效后额外读九项，重新同步后恢复',()=>{
  const {gl,open}=fixture()
  gl.blendFuncSeparateIndexed=()=>{}
  const original=gl.blendFuncSeparateIndexed
  const pass=open()
  const measure=()=>{
    const n=gl.reads
    pass.batch(()=>{for(let i=0;i<5;i++)pass.render(pass.begin)})
    return gl.reads-n
  }
  assert.equal(measure(),4)
  gl.blendFuncSeparateIndexed(0,1,0,1,0)
  assert.equal(measure(),13)
  const mirror=acquireWebGLStateMirror(gl)
  assert.ok(mirror.resync())
  assert.equal(measure(),4)
  mirror.release()
  pass.dispose()
  assert.equal(gl.blendFuncSeparateIndexed,original)
})

test('强制关闭镜像及方法不可覆盖时仍按批次保护状态',()=>{
  for(const enabled of [false,true]){
    const {gl,open}=fixture()
    if(enabled)Object.defineProperty(gl,'blendFunc',{value:gl.blendFunc})
    const pass=open(enabled)
    assert.equal(gl.reads,0)
    assert.equal(Object.hasOwn(gl,'depthMask'),false)
    pass.batch(()=>{pass.render(pass.begin);pass.render(pass.begin)})
    assert.equal(gl.reads,13)
    assert.deepEqual(gl.calls[0],['depthMask',false])
    pass.dispose()
  }
})

test('失效自动同步一次，丢失上下文时跳过绘制，恢复后不再使用旧值',()=>{
  const {gl,open}=fixture()
  const pass=open(),mirror=acquireWebGLStateMirror(gl)
  const draw=()=>{
    const stats=createRenderFrame()
    pass.batch(()=>pass.render(()=>{if(pass.begin())stats.submitted++}),undefined,stats)
    return stats
  }
  assert.equal(draw().mirrorHits,1)
  mirror.invalidate()
  const sync=draw()
  assert.equal(sync.mirrorResyncs,1)
  assert.equal(sync.stateReads,9)
  assert.equal(draw().stateReads,0)
  gl.lost=true
  gl.canvas.dispatchEvent(new Event('webglcontextlost'))
  const reads=gl.reads
  const lost=draw()
  assert.equal(lost.statePath,'lost')
  assert.equal(lost.submitted+lost.wipes,0)
  assert.equal(gl.reads,reads)
  gl.initial.DEPTH_FUNC=gl.ALWAYS
  gl.lost=false
  gl.canvas.dispatchEvent(new Event('webglcontextrestored'))
  assert.equal(draw().mirrorResyncs,1)
  assert.equal(mirror.read().DEPTH_FUNC,gl.ALWAYS)
  assert.equal(draw().mirrorHits,1)
  mirror.release()
  pass.dispose()
})

test('校验帧用真实值还原，三批一致后自动退出复核，普通帧不查询九项',()=>{
  const {gl,open}=fixture()
  const pass=open()
  gl.initial.DEPTH_WRITEMASK=true
  const stats=createRenderFrame()
  stats.verifyMirror=true
  pass.batch(()=>pass.render(pass.begin),undefined,stats)
  assert.deepEqual(gl.calls[0],['depthMask',true])
  assert.deepEqual([stats.stateReads,stats.mirrorChecks,stats.mirrorMismatches,stats.mirrorResyncs],[9,1,1,1])
  assert.equal(stats.lastMismatch,'DEPTH_WRITEMASK')
  for(const expected of [13,13,13,4,4]){
    const before=gl.reads
    pass.render(pass.begin)
    assert.equal(gl.reads-before,expected)
  }
  pass.dispose()
})

test('连续偏差跨使用者共用安全回退，显式重新同步后恢复',()=>{
  const gl=context(),a=acquireWebGLStateMirror(gl),b=acquireWebGLStateMirror(gl)
  const stats=createRenderFrame()
  stats.verifyMirror=true
  gl.initial.DEPTH_FUNC=gl.ALWAYS
  assert.equal(a.capture({},stats).DEPTH_FUNC,gl.ALWAYS)
  stats.verifyMirror=false
  gl.initial.DEPTH_FUNC=gl.LEQUAL
  assert.equal(b.capture({},stats).DEPTH_FUNC,gl.LEQUAL)
  assert.equal(a.read(),null)
  a.capture({},stats)
  assert.deepEqual([stats.mirrorChecks,stats.mirrorMismatches,stats.mirrorFallbacks,stats.stateReads],[2,2,2,27])
  assert.ok(b.resync())
  a.capture({},stats)
  assert.equal(stats.mirrorHits,1)
  assert.equal(stats.stateReads,27)
  a.release();b.release()
})

test('外部替换方法时一直实时读取，原方法回归后重建镜像',()=>{
  const gl=context(),mirror=acquireWebGLStateMirror(gl)
  const original=gl.depthMask
  gl.depthMask=()=>{}
  const stats=createRenderFrame()
  mirror.capture({},stats)
  mirror.capture({},stats)
  assert.equal(stats.mirrorFallbacks,2)
  assert.equal(gl.depthMask===original,false)
  gl.depthMask=original
  mirror.capture({},stats)
  assert.equal(stats.mirrorResyncs,1)
  mirror.capture({},stats)
  assert.equal(stats.mirrorHits,1)
  mirror.release()
})
