const {resolveRepoPath}=require('./electronWorkspace.cjs')
const {app,BrowserWindow}=require('electron')
const assert=require('node:assert/strict')
app.setPath('userData',process.cwd())
app.commandLine.appendSwitch('use-angle','swiftshader')
app.commandLine.appendSwitch('enable-unsafe-swiftshader')

// Runs in an independent Babylon scene, with the Lab service, memory and task registries.
async function probe(){
  const {Engine}=await import('/node_modules/@babylonjs/core/Engines/engine.js')
  const {Scene}=await import('/node_modules/@babylonjs/core/scene.js')
  const {FreeCamera}=await import('/node_modules/@babylonjs/core/Cameras/freeCamera.js')
  const {Vector3}=await import('/node_modules/@babylonjs/core/Maths/math.vector.js')
  const {Color4}=await import('/node_modules/@babylonjs/core/Maths/math.color.js')
  const {CreatePlane}=await import('/node_modules/@babylonjs/core/Meshes/Builders/planeBuilder.js')
  const {ShaderMaterial}=await import('/node_modules/@babylonjs/core/Materials/shaderMaterial.js')

  const {skillEffectLabModule,LAB_SKILL_EFFECT}=await import('/labs/modules/shared/skill-effect/index.ts')
  const {LabServiceRegistry}=await import('/labs/kit/labServiceRegistry.ts')
  const {LabMemoryRegistry}=await import('/labs/kit/shared-memory/LabMemory.ts')
  const {LabConfig}=await import('/labs/kit/config/LabConfig.ts')
  const {SystemRunner}=await import('/core/system-runtime/SystemRunner.ts')
  const services=new LabServiceRegistry(), registry=new LabMemoryRegistry(), runner=new SystemRunner()
  const config=new LabConfig({format:'lab-config',version:1,labId:'skill-effect-probe',modules:{
    'skill-effect':{defaultPresetId:'demo_renew_guard',audioEnabled:false}
  }})
  const owner=skillEffectLabModule.id
  services.setPhase('setup')
  const canvas=document.querySelector('canvas')
  const gl=canvas.getContext('webgl2',{stencil:true,alpha:false,antialias:false})
  const engine=new Engine(gl,false)
  const width=816,height=624
  engine.setSize(width,height)
  const scene=new Scene(engine)
  scene.clearColor=new Color4(.1,.15,.2,1)
  new FreeCamera('host',new Vector3(0,0,-3),scene)
  const mesh=CreatePlane('host',{size:1},scene)
  mesh.position.x=-1
  mesh.material=new ShaderMaterial('host',scene,{
    vertexSource:'attribute vec3 position; uniform mat4 worldViewProjection; void main(){gl_Position=worldViewProjection*vec4(position,1.);}',
    fragmentSource:'precision highp float; void main(){gl_FragColor=vec4(.7,.2,.1,1.);}'
  },{attributes:['position'],uniforms:['worldViewProjection']})
  await scene.whenReadyAsync()
  const pixels=()=>{
    const rgba=new Uint8Array(width*height*4)
    gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,rgba)
    const error=gl.getError()
    if(error)throw Error('WebGL error '+error)
    return new Uint32Array(rgba.buffer)
  }
  const changed=(a,b)=>a.reduce((n,p,i)=>n+(p!==b[i]),0)

  const ctx={engine,scene,canvas,config,memory:registry.scope(owner),services:services.scope(owner,new Set()),
    scheduler:{register:task=>runner.register(owner,task),get isPaused(){return runner.isPaused}},
    viewport:{isBabylonRenderingPaused:false}}
  const lifecycle=await skillEffectLabModule.setup(ctx)
  const api=services.scope('consumer',new Set([owner])).get(LAB_SKILL_EFFECT)
  services.setPhase('start')
  await lifecycle.start()
  const host=()=>{scene.render();return pixels()}
  const base=host()
  const catalog=await api.getCatalog()
  const lazy=!window.effekseer
  await api.preload('demo_renew_guard')
  const cached=api.inspect().cachedResourceCount
  const {validateDialogueEffect,runDialogueEffect}=await import('/labs/modules/shared/dialogue/dialogue.effects.ts')
  const {dungeonMapActionExecutorLabModule}=await import('/labs/modules/dungeon/dungeon-map-action-executor/dungeonMapActionExecutor.labModule.ts')
  const {invokeAction}=services.scope('dialogue',new Set())
  let executor
  await dungeonMapActionExecutorLabModule.setup({
    ...ctx,memory:{acquire:()=>({current:{loadId:1}})},communication:{on:()=>()=>{}},
    services:{get:()=>({registerPreparation:()=>()=>{}}),set:(_,api)=>{executor=api},
      invokeAction:services.scope('dungeon-map-action-executor',new Set()).invokeAction}
  })
  const play=(x,group)=>({type:'service',commandId:'skill-effect.play',parameters:{presetId:'demo_renew_guard',x,group}})
  const instruction={kind:'action',id:'fx',action:play(195,'b'),next:'done'}
  validateDialogueEffect(instruction,{},invokeAction)
  await executor.execute(play(-195,'a'),{loadId:1})
  const next=await runDialogueEffect({},instruction,{},new AbortController().signal,undefined,invokeAction)
  if(next!=='done')throw Error('Dialogue did not advance')
  const [left,right]=api.inspect().instances.map(item=>api.getInstance(item.id))
  const active=registry.scope('consumer').readScalar('skill-effect.runtime',['activeCount'])
  runner.update('presentation',.5)
  const both=host()
  left.pause()
  runner.update('presentation',.1)
  const frames=[left.inspect().frame,right.inspect().frame]
  runner.setPaused(true)
  runner.update('presentation',.2)
  runner.setPaused(false)
  runner.update('presentation',0)
  const resumed=[left.inspect().status,right.inspect().status,right.inspect().frame]
  await executor.execute({type:'service',commandId:'skill-effect.stop-group',parameters:{group:'b'}},{loadId:1})
  const only=host()
  left.resume()
  runner.update('presentation',.1)
  const advanced=host()
  runner.update('presentation',10)
  const final=host()
  const preview=await api.play({presetId:'demo_renew_guard',seed:523,x:33},{paused:true,frame:30})
  const original=host()
  preview.seek(48)
  const later=host()
  preview.seek(30)
  const rewind=changed(original,host())
  preview.stop()
  const clone=await preview.replay({paused:true,frame:30})
  const replay=changed(original,host())
  clone.stop()
  const more=await api.play()
  services.setPhase('dispose')
  lifecycle.dispose()
  await Promise.resolve()
  const result={rewind,replay,moved:changed(original,later),lazy,count:catalog.length,cached,active,frames,resumed,
    both:changed(base,both),only:changed(base,only),advanced:changed(only,advanced),final:changed(base,final),
    status:[(await left.finished).status,(await right.finished).status,(await more.finished).status],
    remaining:services.inspect().length,unloaded:changed(base,host())}
  engine.dispose()
  return result
}

app.whenReady().then(async()=>{
  const {createServer,build}=await import('vite')
  const {skillPresetRequest,skillManifest}=await import('./skillPresetStore.mjs')
  const server=await createServer({root:resolveRepoPath(),resolve:{alias:{'@':resolveRepoPath()}},configFile:false,
    cacheDir:resolveRepoPath('node_modules/.cache/skill-module-vite'),
    server:{host:'127.0.0.1',port:1207,open:false,hmr:false},optimizeDeps:{noDiscovery:true,include:['react','react/jsx-dev-runtime','react-dom/client','react-dom']},
    plugins:[{name:'effect-host',configureServer(s){
      s.middlewares.use('/api/skill-effects',(req,res)=>req.method==='GET'?skillPresetRequest(req,res,resolveRepoPath('config/skillEffects')):res.end())
      s.middlewares.use('/probe',(_req,res)=>{
        res.setHeader('Content-Type','text/html')
        res.end('<canvas></canvas>')
      })
    }}]})
  try{
    await server.listen()
    const win=new BrowserWindow({show:false,webPreferences:{offscreen:true,backgroundThrottling:false}})
    win.webContents.on('console-message',d=>{if(!d.message.includes('Security Warning'))console.log(d.message.slice(0,600))})
    await win.loadURL(server.resolvedUrls.local[0]+'probe')
    const verify=result=>{
      console.log(JSON.stringify(result))
      assert.ok(result.moved>100)
      assert.equal(result.rewind+result.replay,0)
      assert.ok(result.lazy && result.count>0 && result.cached>0 && result.active===2)
      assert.deepEqual(result.frames,[30,36])
      assert.deepEqual(result.resumed,['paused','playing',36])
      assert.ok(result.both>result.only && result.only>100 && result.advanced>100)
      assert.equal(result.final+result.unloaded+result.remaining,0)
      assert.deepEqual(result.status,['completed','cancelled','cancelled'])
    }
    const result=await win.webContents.executeJavaScript('('+probe.toString()+')().catch(e=>{console.error(e.stack);throw e})')
    verify(result)
    // Exercise the published manifest, raw TOML and file:// URL resolution as well.
    const fs=require('node:fs/promises'),path=require('node:path')
    const {pathToFileURL}=require('node:url')
    const outDir=resolveRepoPath('node_modules/.cache/skill-effect-probe')
    // createServer sets NODE_ENV in this process. Compile the second probe in production mode.
    process.env.NODE_ENV='production'
    await build({root:resolveRepoPath(),base:'./',configFile:false,logLevel:'error',
      resolve:{alias:{'@':resolveRepoPath()}},build:{outDir,copyPublicDir:false,
        rollupOptions:{input:'virtual:probe',output:{entryFileNames:'assets/probe.js'}}},
      plugins:[{name:'module-probe',resolveId:id=>id==='virtual:probe'?id:null,load:id=>id==='virtual:probe'
        ?'window.result=('+probe.toString()+')().catch(e=>{console.error(e.stack);throw e})':null}]})
    const presets=resolveRepoPath('config/skillEffects')
    await fs.cp(presets,path.join(outDir,'config/skillEffects'),{recursive:true})
    await fs.writeFile(path.join(outDir,'config/skillEffects.json'),JSON.stringify(await skillManifest(presets)))
    await fs.writeFile(path.join(outDir,'index.html'),'<canvas></canvas><script type="module" src="./assets/probe.js"></script>')
    const from=pathToFileURL(path.join(outDir,'resources')+path.sep).href
    const to=pathToFileURL(resolveRepoPath('public/resources')+path.sep).href
    win.webContents.session.webRequest.onBeforeRequest({urls:['file://*/*']},(req,next)=>{
      next(req.url.startsWith(from)?{redirectURL:to+req.url.slice(from.length)}:{})
    })
    await win.loadFile(path.join(outDir,'index.html'))
    verify(await win.webContents.executeJavaScript('window.result'))
    win.destroy()
  }finally{await server.close()}
  app.exit(0)
}).catch(error=>{console.error(error);app.exit(1)})
