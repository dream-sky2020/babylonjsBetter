// Share one set of hooks per context. Never patch a prototype, intercept reads
// or consume the host's WebGL error queue.
const mirrors=new WeakMap()
const fields=[
  'DEPTH_WRITEMASK','DEPTH_FUNC','CULL_FACE_MODE',
  'BLEND_SRC_RGB','BLEND_DST_RGB','BLEND_SRC_ALPHA','BLEND_DST_ALPHA',
  'BLEND_EQUATION_RGB','BLEND_EQUATION_ALPHA'
]

// Cold initialization and the unified renderer's direct-query fallback must
// cover exactly the same state. The caller owns the output buffer.
export function readWebGLState(gl,out,stats){
  for(const key of fields)out[key]=gl.getParameter(gl[key])
  if(stats)stats.stateReads+=fields.length
  return out
}

function install(gl){
  const state={}
  const hooks=[]
  let valid=false,probation=0,blocked=false
  const invalidate=()=>{valid=false}
  const intact=()=>hooks.every(h=>gl[h.name]===h.wrapper)
  function accept(values){
    valid=false
    if(gl.isContextLost() || !intact())return false
    for(const key of fields){
      const value=values[key]
      if(key==='DEPTH_WRITEMASK'?typeof value!=='boolean':!Number.isInteger(value))return false
    }
    if(values!==state)Object.assign(state,values)
    valid=true
    return true
  }
  function resync(){
    valid=false
    if(gl.isContextLost() || !intact() || !accept(readWebGLState(gl,state)))return false
    probation=0
    blocked=false
    return true
  }
  function read(out){
    if(!valid)return null
    if(gl.isContextLost() || !intact()){
      invalidate()
      return null
    }
    return Object.assign(out??{},state)
  }

  // Capture once, before any effect write. A check also supplies the actual
  // restore snapshot, so recovery never requires a second set of nine reads.
  function capture(out,stats){
    if(gl.isContextLost()){invalidate();return null}
    if(!intact())invalidate()
    if(blocked || !valid){
      readWebGLState(gl,out,stats)
      if(!blocked && accept(out)){
        if(stats){stats.mirrorResyncs++;stats.statePath='resync'}
      }else if(stats){stats.mirrorFallbacks++;stats.statePath='fallback'}
      return out
    }
    if(!probation && !stats?.verifyMirror){
      if(stats){stats.mirrorHits++;stats.statePath='mirror'}
      return Object.assign(out,state)
    }

    readWebGLState(gl,out,stats)
    if(stats){stats.mirrorChecks++;stats.statePath='check'}
    const key=fields.find(name=>state[name]!==out[name])
    if(!key){
      if(probation)probation--
      return out
    }
    if(stats){stats.mirrorMismatches++;stats.lastMismatch=key}
    // A second drift during the next three batches indicates untracked writes.
    // Stay on direct reads until the owner explicitly resyncs or recreates us.
    if(probation || !accept(out)){
      invalidate()
      blocked=true
      if(stats){stats.mirrorFallbacks++;stats.statePath='fallback'}
    }else{
      probation=3
      if(stats){stats.mirrorResyncs++;stats.statePath='resync'}
    }
    return out
  }

  // WebGL can reject a command without throwing. Accept only known argument
  // combinations. A doubtful write requires a fresh snapshot before reuse.
  const factors=new Set([gl.ZERO,gl.ONE,gl.SRC_COLOR,gl.ONE_MINUS_SRC_COLOR,
    gl.DST_COLOR,gl.ONE_MINUS_DST_COLOR,gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,
    gl.DST_ALPHA,gl.ONE_MINUS_DST_ALPHA,gl.CONSTANT_COLOR,gl.ONE_MINUS_CONSTANT_COLOR,
    gl.CONSTANT_ALPHA,gl.ONE_MINUS_CONSTANT_ALPHA])
  const constantColor=x=>x===gl.CONSTANT_COLOR || x===gl.ONE_MINUS_CONSTANT_COLOR
  const constantAlpha=x=>x===gl.CONSTANT_ALPHA || x===gl.ONE_MINUS_CONSTANT_ALPHA
  const equation=x=>x===gl.FUNC_ADD || x===gl.FUNC_SUBTRACT || x===gl.FUNC_REVERSE_SUBTRACT ||
    (x!==undefined && (x===gl.MIN || x===gl.MAX))
  function blend(src,dst,srcAlpha,dstAlpha){
    if(!(factors.has(src)||src===gl.SRC_ALPHA_SATURATE) || !factors.has(dst) ||
       !(factors.has(srcAlpha)||srcAlpha===gl.SRC_ALPHA_SATURATE) || !factors.has(dstAlpha) ||
       (constantColor(src)&&constantAlpha(dst)) || (constantAlpha(src)&&constantColor(dst)))return invalidate()
    state.BLEND_SRC_RGB=src
    state.BLEND_DST_RGB=dst
    state.BLEND_SRC_ALPHA=srcAlpha
    state.BLEND_DST_ALPHA=dstAlpha
  }
  function equations(rgb,alpha){
    if(!equation(rgb)||!equation(alpha))return invalidate()
    state.BLEND_EQUATION_RGB=rgb
    state.BLEND_EQUATION_ALPHA=alpha
  }
  const writes={
    depthMask(value){state.DEPTH_WRITEMASK=!!value},
    depthFunc(value){
      if(!Number.isInteger(value)||value<gl.NEVER||value>gl.ALWAYS)return invalidate()
      state.DEPTH_FUNC=value
    },
    cullFace(value){
      if(value!==gl.FRONT && value!==gl.BACK && value!==gl.FRONT_AND_BACK)return invalidate()
      state.CULL_FACE_MODE=value
    },
    blendFunc:(src,dst)=>blend(src,dst,src,dst),
    blendFuncSeparate:blend,
    blendEquation:value=>equations(value,value),
    blendEquationSeparate:equations
  }
  // Babylon adds these aliases when OES_draw_buffers_indexed is available.
  // Indexed writes are outside the single-target contract. Fall back to GL.
  for(const name of ['blendFuncIndexed','blendFuncSeparateIndexed','blendEquationIndexed','blendEquationSeparateIndexed']){
    if(typeof gl[name]==='function')writes[name]=invalidate
  }
  function detach(){
    invalidate()
    gl.canvas?.removeEventListener?.('webglcontextlost',invalidate)
    gl.canvas?.removeEventListener?.('webglcontextrestored',invalidate)
    for(const {name,descriptor,wrapper} of hooks){
      // A later owner may have replaced this method. Leave its hook intact.
      if(gl[name]!==wrapper)continue
      if(descriptor)Object.defineProperty(gl,name,descriptor)
      else delete gl[name]
    }
  }
  try{
    for(const [name,record] of Object.entries(writes)){
      const descriptor=Object.getOwnPropertyDescriptor(gl,name)
      const original=gl[name]
      if(typeof original!=='function'||(descriptor&&!('value' in descriptor)))throw Error(name)
      function wrapper(a,b,c,d){
        const result=original.apply(this,arguments)
        if(this===gl && valid)record(a,b,c,d)
        return result
      }
      Object.defineProperty(gl,name,descriptor?{...descriptor,value:wrapper}:
        {configurable:true,writable:true,value:wrapper})
      hooks.push({name,descriptor,wrapper})
    }
    gl.canvas?.addEventListener?.('webglcontextlost',invalidate)
    gl.canvas?.addEventListener?.('webglcontextrestored',invalidate)
    if(!resync())throw Error('WebGL state unavailable')
    return {read,capture,invalidate,resync,detach,refs:0}
  }catch{
    detach()
    return null
  }
}

// Every successful acquisition must have a matching release.
export function acquireWebGLStateMirror(gl){
  if(!gl || typeof gl.getParameter!=='function' || typeof gl.isContextLost!=='function' || gl.isContextLost())return null
  let mirror=mirrors.get(gl)
  if(!mirror){
    mirror=install(gl)
    if(!mirror)return null
    mirrors.set(gl,mirror)
  }
  mirror.refs++
  let released=false
  return {
    read(out){return released?null:mirror.read(out)},
    capture(out,stats){return released?null:mirror.capture(out,stats)},
    invalidate(){if(!released)mirror.invalidate()},
    resync(){return !released && mirror.resync()},
    release(){
      if(released)return
      released=true
      if(--mirror.refs===0){
        mirrors.delete(gl)
        mirror.detach()
      }
    }
  }
}
