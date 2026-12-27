import {acquireWebGLStateMirror,readWebGLState} from './webglStateMirror.js'
import {countDrawCalls} from './renderDiagnostics.js'

const camera=[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,-10,1]

function captureState(gl,snapshot,mirror,stats){
  // Snapshot before Effekseer starts writing. Each pass owns its buffer, even
  // when two players share a mirror. False and ZERO are valid cached values.
  const saved=mirror ? mirror.capture(snapshot,stats) : readWebGLState(gl,snapshot,stats)
  if(!saved || gl.isContextLost())return null
  const program=gl.getParameter(gl.CURRENT_PROGRAM)
  const blend=gl.isEnabled(gl.BLEND),depth=gl.isEnabled(gl.DEPTH_TEST),face=gl.isEnabled(gl.CULL_FACE)
  const set=(key,on)=>on?gl.enable(key):gl.disable(key)
  const colorspace=gl.getParameter(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL)
  const premultiply=gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL)
  return ()=>{
    gl.depthMask(saved.DEPTH_WRITEMASK)
    gl.depthFunc(saved.DEPTH_FUNC)
    gl.cullFace(saved.CULL_FACE_MODE)
    gl.blendFuncSeparate(saved.BLEND_SRC_RGB,saved.BLEND_DST_RGB,saved.BLEND_SRC_ALPHA,saved.BLEND_DST_ALPHA)
    gl.blendEquationSeparate(saved.BLEND_EQUATION_RGB,saved.BLEND_EQUATION_ALPHA)
    set(gl.BLEND,blend)
    set(gl.CULL_FACE,face)
    set(gl.DEPTH_TEST,depth)
    gl.useProgram(program)
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,colorspace)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,premultiply)
  }
}

// Effekseer's JS layer protects buffers, VAO and eight texture slots. Its
// native layer also queries depth/blend/cull on every BeginDraw. Move both
// scopes out of the handle loop, without merging the projection boundaries.
export function createEffectPass(engine,gl,fx,unified=true,stateMirror=true){
  const states=fx.contextStates
  const supported=unified && typeof gl.bindVertexArray==='function' &&
    states?.isWebGL2VAOEnabled && states.effekseer_vao &&
    typeof states.save==='function' && typeof states.restore==='function' &&
    typeof states.disableVAO==='function' && Object.isExtensible(states)
  const snapshot={}
  const mirror=supported && stateMirror ? acquireWebGLStateMirror(gl) : null
  let inBatch=false, restore, legacy=false

  let diagnostics,detach
  function wipe(){
    if(!diagnostics)return engine.wipeCaches(true)
    const start=performance.now()
    diagnostics.wipes++
    try{engine.wipeCaches(true)}
    finally{diagnostics.wipeMs+=performance.now()-start}
  }

  function protect(){
    if(diagnostics && !mirror){
      diagnostics.statePath=stateMirror?'fallback':'direct'
      if(stateMirror)diagnostics.mirrorFallbacks++
    }
    const restoreState=captureState(gl,snapshot,mirror,diagnostics)
    if(!restoreState)return false
    // With restoration disabled the bundled runtime would draw on the host's
    // default VAO. Redirect just this context to its own VAO for the pass.
    const original=Object.getOwnPropertyDescriptor(states,'disableVAO')
    states.save()
    restore=()=>{
      try{
        if(original)Object.defineProperty(states,'disableVAO',original)
        else delete states.disableVAO
        fx.setRestorationOfStatesFlag(true)
        wipe()
      }finally{
        states.restore()
        restoreState()
      }
    }
    states.disableVAO=()=>gl.bindVertexArray(states.effekseer_vao)
    fx.setRestorationOfStatesFlag(false)
    fx.setCameraMatrix(camera)
    return true
  }

  function finish(){
    const reset=restore
    restore=undefined
    legacy=false
    const start=diagnostics && performance.now()
    const wiped=diagnostics?.wipeMs
    try{reset?.()}finally{
      inBatch=false
      if(diagnostics && reset)diagnostics.restoreMs+=Math.max(0,performance.now()-start-(diagnostics.wipeMs-wiped))
    }
  }
  let onFirstDraw,started=false
  function batch(draw,firstDraw,stats){
    if(inBatch)return draw()
    inBatch=true
    onFirstDraw=firstDraw
    diagnostics=stats
    try{return draw()}finally{
      onFirstDraw=undefined
      try{finish()}finally{
        diagnostics=undefined
        detach?.()
        detach=undefined
      }
    }
  }

  // Enter WebGL only when a live, visible handle is about to be submitted.
  function begin(){
    if(started)return true
    if(gl.isContextLost()){
      mirror?.invalidate()
      if(diagnostics)diagnostics.statePath='lost'
      return false
    }
    started=true
    if(onFirstDraw){
      const notify=onFirstDraw
      onFirstDraw=undefined
      notify()
    }
    if(diagnostics && !detach && diagnostics.callsAvailable)detach=countDrawCalls(gl,diagnostics)
    if(!restore && !legacy){
      const start=diagnostics && performance.now()
      legacy=!supported || gl.getParameter(gl.FRAMEBUFFER_BINDING)!==null
      if(!legacy){
        if(!protect()){
          started=false
          if(diagnostics)diagnostics.statePath='lost'
          return false
        }
        if(diagnostics){
          diagnostics.saves++
          diagnostics.saveMs+=performance.now()-start
        }
      }else if(diagnostics){diagnostics.legacy=true;diagnostics.statePath='legacy'}
    }
    if(legacy)fx.setCameraMatrix(camera)
    return true
  }
  function render(draw,view,handles,frame,draft,samples){
    const standalone=!inBatch
    inBatch=true
    started=false
    try{return draw(view,handles,frame,draft,samples)}
    finally{
      try{if(legacy && started)wipe()}
      finally{if(standalone)finish()}
    }
  }
  return {batch,render,begin,dispose(){mirror?.release()},get diagnostics(){return diagnostics}}
}
