import {derive} from './effectRandom.js'
import {createEffectPlan} from './effectPlan.js'
import { Engine } from '@babylonjs/core/Engines/engine'
import { createBackdrop } from './backdrop.js'

export const root = '/resources/SkillEffects/'
import {projection,stage} from './camera.js'

export async function createPlayer(canvas, assetMap) {
  const runtime = window.effekseer
  if (!runtime) throw Error('请先导入独立 Effekseer WebGL 运行库')
  await new Promise((ok,fail)=>runtime.initRuntime(root+'runtime/effekseer.wasm',ok,()=>fail(Error('WASM 初始化失败'))))
  // Additive particles need the destination RGB before the browser composites the canvas.
  const options={alpha:false,antialias:false,stencil:true}
  const gl=canvas.getContext('webgl2',options) || canvas.getContext('webgl',options)
  if (!gl) throw Error('无法创建 WebGL 画布')
  const engine=new Engine(gl,false)
  let view={...stage,x:0,y:0,zoom:1}, draft
  engine.setSize(stage.width,stage.height)
  const fx=runtime.createContext()
  fx.init(gl)
  const audio=new AudioContext()
  const cache=new Map(), voices=new Set(), handles=new Map()
  const lengths=new Map()
  let frame=-1, ticket=0, clips=[]
  const backdrop=await createBackdrop(engine,draw)

  async function load(asset) {
    if (!cache.has(asset.path)) {
      const job=(async()=>{
        if (asset.type==='sound') {
          const response=await fetch(asset.blob || root+asset.path)
          if (!response.ok) throw Error('音效读取失败 '+asset.name)
          return audio.decodeAudioData(await response.arrayBuffer())
        }
        // Local folder imports supply the binary directly. Relative texture/model
        // references resolve only inside the supplied set of files.
        const data=asset.file ? await asset.file.arrayBuffer() : root+(asset.previewPath ?? asset.path)
        const redirect=asset.file ? path=>{
          const key=decodeURIComponent(new URL(path.replaceAll('\\','/'),'https://local/'+asset.path).pathname.slice(1))
          const blob=assetMap.get(key)?.blob
          if(!blob) return root+'missing/'+encodeURIComponent(key)
          // Effekseer chooses the image decoder by the last file extension.
          return /\.(png|jpe?g)$/i.test(key) ? blob+'#.png' : blob
        } : undefined
        return new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>reject(Error('特效加载超时 '+asset.name)),20000)
          const result=fx.loadEffect(data,1,()=>{
            clearTimeout(timer)
            queueMicrotask(()=>resolve(result))
          },(reason,path)=>{
            clearTimeout(timer)
            reject(Error('资源缺失或格式不支持 '+(path || asset.name)))
          },redirect)
        })
      })()
      cache.set(asset.path,job)
      job.catch(()=>cache.delete(asset.path))
    }
    return cache.get(asset.path)
  }

  function silence() {
    for (const source of voices) source.stop()
    voices.clear()
  }
  function reset() {
    silence()
    fx.stopAll()
    fx.update()
    handles.clear()
    frame=-1
  }
  // Measure once while transport is stopped. A live emitter can be infinite.
  // The probe budget only limits measurement, never standalone playback.
  function measure(clip,resource) {
    if(clip.type==='sound') return Math.max(1,Math.ceil(resource.duration*6000/clip.pitch))
    const key=JSON.stringify([clip.path,clip.speed])
    if(lengths.has(key))return lengths.get(key)
    reset()
    const probe=fx.play(resource,0,0,0)
    if(!probe)throw Error('无法测量特效时长')
    probe.setRandomSeed(1)
    probe.setSpeed(clip.speed/100)
    const until=performance.now()+650
    let n=0
    while(probe.exists && n<3600 && performance.now()<until){fx.update();n++}
    const result=probe.exists?null:Math.max(1,n)
    reset()
    lengths.set(key,result)
    return result
  }
  function draw() {
    engine.wipeCaches(true)
    gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight)
    backdrop.render(view)
    fx.setCameraMatrix([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,-10,1])
    for(const [clip,h] of handles) {
      if(!h.exists || clip.frame>frame) continue
      let value=draft?.clip===clip?draft.value:clip
      if(clip.sample){
        value={...clip,...clip.sample(frame)}
        h.setScale(...Array(3).fill(value.scale/100))
        h.setRotation(0,0,value.rotation*Math.PI/180)
      }
      fx.setProjectionMatrix(projection(view,value))
      fx.beginDraw()
      try { fx.drawHandle(h) } finally { fx.endDraw() }
    }
    gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight)
    engine.wipeCaches(true)
  }
  function setView(next) {
    view=next
    const ratio=Math.min(window.devicePixelRatio||1,4096/Math.max(view.width,view.height))
    engine.setSize(Math.max(1,Math.round(view.width*ratio)),Math.max(1,Math.round(view.height*ratio)))
    draw()
  }
  function transform(clip,value) {
    draft=value ? {clip,value} : undefined
    const h=handles.get(clip)
    if(h?.exists){
      const c=value??clip
      h.setScale(...Array(3).fill(c.scale/100))
      h.setRotation(0,0,c.rotation*Math.PI/180)
    }
    draw()
  }
  function seek(to) {
    // Rebuild only overlapping emitters when seeking. Empty space on the
    // timeline costs no simulation ticks, even far beyond the first minute.
    const effects=clips.filter(({clip:c})=>c.type==='effect' && c.frame+c.duration>to)
    if(to<frame) reset()
    if(frame===-1) frame=Math.min(to,...effects.map(({clip:c})=>c.frame-(c.offset||0)-1))
    while(frame<to) {
      if(!handles.size){
        const starts=effects.map(({clip:c})=>c.frame-(c.offset||0)).filter(n=>n>frame)
        frame=Math.min(to,...starts)
      }else frame++
      fx.update()
      for(const [clip,h] of handles) {
        if(frame>=clip.frame+clip.duration || !h.exists) {
          // A finite effect may outlive the initial probe. Remember its actual
          // end for the next insertion and for restoring a trimmed clip.
          if(!h.exists && clip.duration===Infinity){
            lengths.set(JSON.stringify([clip.path,clip.speed]),frame-clip.frame)
          }
          if(h.exists) h.stop()
          handles.delete(clip)
        }
      }
      for(const {clip,resource,particleSeed} of effects) {
        if(clip.frame-(clip.offset||0)!==frame) continue
        const h=fx.play(resource,0,0,0)
        if(!h) throw Error('特效实例不足')
        h.setRandomSeed(particleSeed)
        h.setScale(...Array(3).fill(clip.scale/100))
        h.setRotation(0,0,clip.rotation*Math.PI/180)
        h.setSpeed(clip.speed/100)
        handles.set(clip,h)
      }
    }
    draw()
  }
  async function prepare(list,to,seed) {
    const id=++ticket
    const ready=await Promise.all(list.filter(c=>!c.muted).map(async clip=>{
      const asset=assetMap.get(clip.path)
      if(!asset || asset.type!==clip.type) throw Error('请先导入素材 '+clip.path)
      // Both halves of a split share the same source origin, even after seeking.
      const origin=clip.frame-(clip.offset??0)
      const key=clip.id??[clip.path,clip.track,origin].join(':')
      const particleSeed=clip.particleSeed??(seed===undefined?1:derive(seed,'static:'+key)>>>1)
      return {clip,particleSeed,resource:await load(asset)}
    }))
    if(id!==ticket) return false
    reset()
    clips=ready
    seek(to)
    return true
  }
  function schedule(from) {
    silence()
    const now=audio.currentTime
    for(const {clip:c,resource} of clips) {
      if(c.type!=='sound'||c.frame+c.duration<=from) continue
      const rate=c.pitch/100, offset=((c.offset||0)+Math.max(0,from-c.frame))/60*rate
      if(offset>=resource.duration) continue
      const source=audio.createBufferSource(), gain=audio.createGain(), pan=audio.createStereoPanner()
      source.buffer=resource
      source.playbackRate.value=rate
      gain.gain.value=c.volume/100
      pan.pan.value=c.pan/100
      source.connect(gain).connect(pan).connect(audio.destination)
      voices.add(source)
      source.onended=()=>{ voices.delete(source); source.disconnect(); gain.disconnect(); pan.disconnect() }
      source.start(now+Math.max(0,c.frame-from)/60,offset)
      source.stop(now+(c.frame+c.duration-from)/60)
    }
    return now
  }
  window.addEventListener('pagehide',e=>{
    if(e.persisted) return
    reset()
    runtime.releaseContext(fx)
    engine.dispose()
    audio.close()
  })
  function finished(){
    return !handles.size && clips.every(({clip:c})=>frame>=
      (c.type==='sound'?c.frame+c.duration:c.frame))
  }
  async function prepareEffect(doc,inputs={},to=0,options={}){
    const plan=createEffectPlan(doc,inputs,options)
    return await prepare(plan.clips,to,plan.seed)?plan:null
  }
  return {setView,transform,prepareEffect,prepare,seek,schedule,silence,audio,load,gl,backdrop,measure,finished}
}
