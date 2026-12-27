import {derive} from '../random/random.js'
import {createEffectPlan} from './effectPlan.js'
import {createEffectAudio} from './audio.js'

// Each transport advances its own handles. The host decides when to draw and
// supplies absolute 60 Hz frames, so seeking never starts a second render loop.
export function createEffectPlayback({fx,assetMap,load,audio,render,release,shared=false}){
  const handles=new Map()
  // Each timeline owns its samples, even when two players share a plan.
  const samples=new Map()
  let redraw=false
  function applyTransform(h,value){
    const scale=value.scale/100
    h.setScale(scale,scale,scale)
    h.setRotation(0,0,value.rotation*Math.PI/180)
  }
  function sampleFrame(sample,clip){
    if(frame<clip.frame)return
    sample.value=clip.sample(frame,sample.output)
    applyTransform(handles.get(clip),sample.value)
  }
  const sound=createEffectAudio(audio)
  const {silence}=sound
  let draft,closing,drawable=false
  const hasVisual=()=>drawable
  function ensureActive(){
    if(closing)throw Error('特效播放器已释放')
  }
  const lengths=new Map()
  let frame=-1, ticket=0, clips=[]
  function step(){
    if(!shared)return fx.update()
    fx.beginUpdate()
    try{
      for(const handle of handles.values())if(handle.exists)fx.updateHandle(handle,1)
    }finally{fx.endUpdate()}
  }
  function reset() {
    drawable=redraw=false
    samples.clear()
    silence()
    if(shared){
      for(const handle of handles.values())if(handle.exists)handle.stop()
      handles.clear()
      // Effekseer defers particle reclamation after stop. Flush without
      // updating any other timeline before allocating replacement handles.
      if(clips.length)step()
    }else{
      fx.stopAll()
      handles.clear()
    }
    step()
    frame=-1
  }
  // Measure once while transport is stopped. A live emitter can be infinite.
  // The probe budget only limits measurement, never standalone playback.
  function measure(clip,resource) {
    ensureActive()
    if(shared)throw Error('共享播放上下文不支持时长探测')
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
  function transform(clip,value) {
    ensureActive()
    draft=value ? {clip,value} : undefined
    const h=handles.get(clip)
    if(h?.exists)applyTransform(h,value??clip)
  }
  function seek(to) {
    ensureActive()
    if(!Number.isSafeInteger(to)||to<0)throw RangeError('帧位置无效')
    if(to===frame)return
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
      step()
      drawable=false
      for(const [clip,h] of handles) {
        if(frame>=clip.frame+clip.duration || !h.exists) {
          // A finite effect may outlive the initial probe. Remember its actual
          // end for the next insertion and for restoring a trimmed clip.
          if(!h.exists && clip.duration===Infinity){
            lengths.set(JSON.stringify([clip.path,clip.speed]),frame-clip.frame)
          }
          if(h.exists) h.stop()
          handles.delete(clip)
          if(clip.sample)samples.delete(clip)
        }else if(frame>=clip.frame)drawable=true
      }
      for(const {clip,resource,particleSeed} of effects) {
        if(clip.frame-(clip.offset||0)!==frame) continue
        const h=fx.play(resource,0,0,0)
        if(!h) throw Error('特效实例不足')
        h.setRandomSeed(particleSeed)
        applyTransform(h,clip)
        if(clip.sample)samples.set(clip,{output:{},value:clip})
        h.setSpeed(clip.speed/100)
        handles.set(clip,h)
        if(frame>=clip.frame)drawable=true
      }
      // Match a full draw at N before advancing N -> N+1, even during a seek.
      // Prewarm uses the initial transform until the first visible frame.
      redraw=false
      if(drawable && samples.size)samples.forEach(sampleFrame)
    }
  }
  function draw(view){
    ensureActive()
    if(!drawable)return
    // First draw consumes the simulated pose. Paused redraws refresh live inputs.
    if(redraw && samples.size)samples.forEach(sampleFrame)
    redraw=true
    render(view,handles,frame,draft,samples)
  }
  function stop(){
    if(closing)return
    ticket++
    reset()
    draft=undefined
    clips=[]
  }
  function dispose(){
    if(!closing){
      stop()
      closing=Promise.resolve().then(release)
    }
    return closing
  }
  function schedule(from,speed=1,volume=1,end=Infinity){
    ensureActive()
    return sound.schedule(clips,from,speed,volume,end)
  }
  async function prepare(list,to,seed) {
    ensureActive()
    const id=++ticket
    const ready=await Promise.all(list.filter(c=>!c.muted && (audio || c.type!=='sound')).map(async clip=>{
      const asset=assetMap.get(clip.path)
      if(!asset || asset.type!==clip.type) throw Error('请先导入素材 '+clip.path)
      // Both halves of a split share the same source origin, even after seeking.
      const origin=clip.frame-(clip.offset??0)
      const key=clip.id??[clip.path,clip.track,origin].join(':')
      const particleSeed=clip.particleSeed??(seed===undefined?1:derive(seed,'static:'+key)>>>1)
      return {clip,particleSeed,resource:await load(asset)}
    })).catch(error=>{
      if(id===ticket)throw error
    })
    if(id!==ticket) return false
    reset()
    clips=ready
    seek(to)
    return true
  }
  function finished(){
    return !handles.size && clips.every(({clip:c})=>frame>=
      (c.type==='sound'?c.frame+c.duration:c.frame))
  }
  async function prepareEffect(doc,inputs={},to=0,options={}){
    const plan=createEffectPlan(doc,inputs,options)
    return await prepare(plan.clips,to,plan.seed)?plan:null
  }
  return {prepareEffect,prepare,seek,hasVisual,handleCount:()=>handles.size,draw,transform,schedule,silence,load,measure,finished,stop,dispose,
    get frame(){return frame}}
}
