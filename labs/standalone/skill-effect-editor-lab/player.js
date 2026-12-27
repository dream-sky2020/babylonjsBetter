import {Engine} from '@babylonjs/core/Engines/engine'
import {createBackdrop} from './backdrop.js'
import {createBabylonEffectPlayer,stage} from '../../../core/skill-effect/index.js'
export {root} from '../../../core/skill-effect/index.js'

export async function createPlayer(canvas,assetMap){
  // Additive particles need the destination RGB before the browser composites the canvas.
  const options={alpha:false,antialias:false,stencil:true}
  const gl=canvas.getContext('webgl2',options) || canvas.getContext('webgl',options)
  if (!gl) throw Error('无法创建 WebGL 画布')
  const engine=new Engine(gl,false)
  let view={...stage,x:0,y:0,zoom:1}
  engine.setSize(stage.width,stage.height)
  const audio=new AudioContext()
  let playback,backdrop,closing
  async function release(){
    try{await playback?.dispose()}
    finally{
      engine.dispose()
      await audio.close()
    }
  }
  function dispose(){
    window.removeEventListener('pagehide',onHide)
    return closing??=release()
  }
  function onHide(e){if(!e.persisted)void dispose()}
  try{
    playback=await createBabylonEffectPlayer({engine,gl,runtime:window.effekseer,assetMap,audio})
    backdrop=await createBackdrop(engine,draw)
  }catch(error){
    await dispose()
    throw error
  }
  window.addEventListener('pagehide',onHide)
  function draw(){
    if(closing || !backdrop)return
    engine.wipeCaches(true)
    gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight)
    backdrop.render(view)
    playback.draw(view)
  }
  function setView(next) {
    view=next
    const ratio=Math.min(window.devicePixelRatio||1,4096/Math.max(view.width,view.height))
    engine.setSize(Math.max(1,Math.round(view.width*ratio)),Math.max(1,Math.round(view.height*ratio)))
    draw()
  }
  async function prepare(...args){
    const ready=await playback.prepare(...args)
    if(ready)draw()
    return ready
  }
  async function prepareEffect(...args){
    const plan=await playback.prepareEffect(...args)
    if(plan)draw()
    return plan
  }
  function seek(to){playback.seek(to);draw()}
  function transform(clip,value){playback.transform(clip,value);draw()}
  const {schedule,silence,load,measure,finished}=playback
  return {setView,transform,prepareEffect,prepare,seek,schedule,silence,audio,load,gl,backdrop,measure,finished,dispose}
}
