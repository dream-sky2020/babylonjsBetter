import {createEffectPass} from './renderPass.js'
import {writeProjection} from './projection.js'
import {createEffectPlayback} from './playback.js'
import {createEffectResources,root} from './resources.js'

const initializations=new WeakMap()
export function initializeEffekseer(runtime,assetRoot=root){
  if(!runtime)throw Error('请先加载 Effekseer WebGL 运行库')
  if(!initializations.has(runtime)){
    const ready=new Promise((resolve,reject)=>runtime.initRuntime(assetRoot+'runtime/effekseer.wasm',resolve,
      ()=>reject(Error('WASM 初始化失败'))))
    initializations.set(runtime,ready)
    ready.catch(()=>initializations.delete(runtime))
  }
  return initializations.get(runtime)
}

// Call after scene.render() on the host's current viewport. Never resize, clear,
// or present the host canvas. Each handle needs its own projection boundary.
function createDrawEffects(fx,pass){
  const matrix=new Float32Array(16)
  function drawHandle(h,clip){
    const stats=pass.diagnostics
    if(clip.frame>frame){if(stats)stats.prewarm++;return}
    if(frame>=clip.frame+clip.duration || !h.exists){if(stats)stats.expired++;return}
    const value=clip.sample?samples.get(clip).value:(draft?.clip===clip?draft.value:clip)
    writeProjection(matrix,view,value,clip.path)
    if(!pass.begin())return
    const start=stats && performance.now()
    try{
      fx.setProjectionMatrix(matrix)
      fx.beginDraw()
      try{fx.drawHandle(h)}finally{fx.endDraw()}
      if(stats)stats.submitted++
    }finally{if(stats)stats.drawMs+=performance.now()-start}
  }
  // Map.forEach supplies the handle and clip without allocating entry pairs.
  let view,frame,draft,samples
  return (nextView,handles,nextFrame,nextDraft,nextSamples)=>{
    view=nextView
    frame=nextFrame
    draft=nextDraft
    samples=nextSamples
    try{handles.forEach(drawHandle)}
    finally{view=draft=samples=undefined}
  }
}

async function openContext({engine,gl,runtime,assetMap,audio,assetRoot=root,unifiedState=true,stateMirror=true}){
  if(!gl || engine.getRenderingCanvas()!==gl.canvas || engine.isWebGPU)
    throw Error('特效需要宿主 Babylon.js 引擎的 WebGL 上下文')
  await initializeEffekseer(runtime,assetRoot)
  if(engine.isDisposed || gl.isContextLost())throw Error('宿主渲染上下文不可用')
  const fx=runtime.createContext()
  try{
    fx.init(gl)
    fx.setRestorationOfStatesFlag(true)
  }catch(error){
    runtime.releaseContext(fx)
    throw error
  }finally{
    engine.wipeCaches(true)
  }
  const pass=createEffectPass(engine,gl,fx,unifiedState,stateMirror)
  function close(){
    try{runtime.releaseContext(fx)}
    finally{
      pass.dispose()
      if(!engine.isDisposed)engine.wipeCaches(true)
    }
  }
  let drawEffects,resources
  try{
    drawEffects=createDrawEffects(fx,pass)
    resources=createEffectResources(fx,assetMap,audio,assetRoot)
  }catch(error){
    close()
    throw error
  }
  return {
    fx,assetMap,audio,load:resources.load,resources,drawBatch:pass.batch,
    render(view,handles,frame,draft,samples){
      pass.render(drawEffects,view,handles,frame,draft,samples)
    },
    async release(){
      try{await resources.dispose()}
      finally{close()}
    }
  }
}

export async function createBabylonEffectPlayer(options){
  return createEffectPlayback(await openContext(options))
}

// One context per Lab. Never call stopAll/update on behalf of a single instance.
export async function createBabylonEffectPool(options){
  const context=await openContext(options)
  const active=new Set()
  let closing
  function create(){
    if(closing)throw Error('特效资源池已释放')
    const player=createEffectPlayback({...context,shared:true,release:()=>active.delete(player)})
    active.add(player)
    return player
  }
  async function preload(doc){
    if(closing)throw Error('特效资源池已释放')
    await Promise.all(doc.clips.map(clip=>{
      if(clip.muted || !doc.tracks[clip.type][clip.track-1] || (!context.audio && clip.type==='sound'))return
      const asset=context.assetMap.get(clip.path)
      if(asset?.type!==clip.type)throw Error('缺少特效素材 '+clip.path)
      return context.load(asset)
    }))
  }
  function dispose(){
    return closing??=Promise.all([...active].map(player=>player.dispose())).then(context.release)
  }
  return {create,preload,dispose,drawBatch:context.drawBatch,get size(){return context.resources.size}}
}
