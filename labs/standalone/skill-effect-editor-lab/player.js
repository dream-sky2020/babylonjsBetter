import { Engine } from '@babylonjs/core/Engines/engine'
import { createBackdrop } from './backdrop.js'

const root = '/skill-local/'
const viewport = 4096

export async function createPlayer(canvas, assetMap) {
  const runtime = window.effekseer
  if (!runtime) throw Error('请先导入独立 Effekseer WebGL 运行库')
  await new Promise((ok,fail)=>runtime.initRuntime(root+'runtime/effekseer.wasm',ok,()=>fail(Error('WASM 初始化失败'))))
  // Additive particles need the destination RGB before the browser composites the canvas.
  const options={alpha:false,antialias:false,stencil:true}
  const gl=canvas.getContext('webgl2',options) || canvas.getContext('webgl',options)
  if (!gl) throw Error('无法创建 WebGL 画布')
  const engine=new Engine(gl,false)
  engine.setSize(816,624)
  const fx=runtime.createContext()
  fx.init(gl)
  const audio=new AudioContext()
  const cache=new Map(), voices=new Set(), handles=new Map()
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
          if(!blob) return '/skill-local/missing/'+encodeURIComponent(key)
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
  function draw() {
    engine.wipeCaches(true)
    backdrop.render()
    fx.setCameraMatrix([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,-10,1])
    for(const [clip,h] of handles) {
      if(!h.exists) continue
      const y=clip.path.startsWith('DreamsCircle/') ? -1 : 1
      fx.setProjectionMatrix([clip.mirror?-1:1,0,0,0, 0,y,0,0, 0,0,1,-viewport/624, 0,0,0,1])
      gl.viewport(408+clip.x-viewport/2,312-clip.y-viewport/2,viewport,viewport)
      fx.beginDraw()
      try { fx.drawHandle(h) } finally { fx.endDraw() }
    }
    gl.viewport(0,0,816,624)
    engine.wipeCaches(true)
  }
  function seek(to) {
    if(to<frame) reset()
    while(frame<to) {
      frame++
      fx.update()
      for(const [clip,h] of handles) {
        if(frame>=clip.frame+clip.duration || !h.exists) {
          if(h.exists) h.stop()
          handles.delete(clip)
        }
      }
      for(const {clip,resource} of clips) {
        if(clip.type!=='effect' || clip.frame!==frame) continue
        const h=fx.play(resource,0,0,0)
        if(!h) throw Error('特效实例不足')
        h.setRandomSeed(1)
        h.setScale(...Array(3).fill(clip.scale/100))
        h.setRotation(0,0,clip.rotation*Math.PI/180)
        h.setSpeed(clip.speed/100)
        handles.set(clip,h)
      }
    }
    draw()
  }
  async function prepare(list,to) {
    const id=++ticket
    const ready=await Promise.all(list.map(async clip=>{
      const asset=assetMap.get(clip.path)
      if(!asset || asset.type!==clip.type) throw Error('请先导入素材 '+clip.path)
      return {clip,resource:await load(asset)}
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
      const rate=c.pitch/100, offset=Math.max(0,from-c.frame)/60*rate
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
  return {prepare,seek,schedule,silence,audio,load,gl,backdrop}
}
