const {resolveRepoPath}=require('./electronWorkspace.cjs')
const {app,BrowserWindow}=require('electron')
const assert=require('node:assert/strict')
app.setPath('userData',process.cwd())
if(!process.env.SKILL_EFFECT_NATIVE_GPU){
  app.commandLine.appendSwitch('use-angle','swiftshader')
  app.commandLine.appendSwitch('enable-unsafe-swiftshader')
}

// Runs in an independent Babylon scene, with no editor UI, player or backdrop.
async function probe(benchmark){
  const {Engine}=await import('/node_modules/@babylonjs/core/Engines/engine.js')
  const {Scene}=await import('/node_modules/@babylonjs/core/scene.js')
  const {FreeCamera}=await import('/node_modules/@babylonjs/core/Cameras/freeCamera.js')
  const {Vector3}=await import('/node_modules/@babylonjs/core/Maths/math.vector.js')
  const {Color4}=await import('/node_modules/@babylonjs/core/Maths/math.color.js')
  const {CreatePlane}=await import('/node_modules/@babylonjs/core/Meshes/Builders/planeBuilder.js')
  const {ShaderMaterial}=await import('/node_modules/@babylonjs/core/Materials/shaderMaterial.js')
  const {acquireWebGLStateMirror,createBabylonEffectPool,createBabylonEffectPlayer,makeClip,root,decode,encode}=await import('/core/skill-effect/index.js')
  const {createRenderFrame}=await import('/core/skill-effect/renderDiagnostics.js')
  const catalog=await (await fetch(root+'catalog.json')).json()
  const assetMap=new Map(catalog.map(a=>[a.path,a]))
  const sample=catalog.find(a=>a.name==='EE01_05_Rejuvenate' && a.type==='effect')
  const clip={...makeClip(sample,0,60),track:1}
  const doc=decode(encode({version:2,name:'probe',fps:60,length:60,tracks:{effect:[true],sound:[true]},clips:[clip]}))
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
  const viewport=()=>String(gl.getParameter(gl.VIEWPORT))
  const host=()=>{scene.render();return pixels()}
  const base=host()
  const result={passes:[],queries:[]}
  const expensive=new Set(['DEPTH_WRITEMASK','DEPTH_FUNC','CULL_FACE_MODE',
    'BLEND_SRC_RGB','BLEND_DST_RGB','BLEND_SRC_ALPHA','BLEND_DST_ALPHA',
    'BLEND_EQUATION_RGB','BLEND_EQUATION_ALPHA'].map(key=>gl[key]))
  function measureQueries(draw,label,expected){
    const original=gl.getParameter
    const descriptor=Object.getOwnPropertyDescriptor(gl,'getParameter')
    let reads=0,total=0
    gl.getParameter=function(key){
      total++
      if(expensive.has(key))reads++
      return original.call(this,key)
    }
    try{draw()}finally{
      if(descriptor)Object.defineProperty(gl,'getParameter',descriptor)
      else delete gl.getParameter
    }
    if(reads!==expected)throw Error(label+' expected '+expected+' state reads, got '+reads)
    result.queries.push({label,reads,total})
  }
  result.geometry=base.reduce((n,p)=>n+(p!==base[0]),0)
  for(let pass=0;pass<2;pass++){
    const player=await createBabylonEffectPlayer({engine,gl,runtime:window.effekseer,assetMap})
    await player.prepareEffect(doc,{},35,{seed:1})
    const before=host()
    const bounds=viewport()
    measureQueries(()=>player.draw({width,height,x:0,y:0,zoom:1}),'single',0)
    const after=pixels()
    const preserved=bounds===viewport() && gl.getParameter(gl.FRAMEBUFFER_BINDING)===null
    const next=host()
    player.stop()
    player.draw({width,height,x:0,y:0,zoom:1})
    const stopped=pixels()
    await player.dispose()
    const released=host()
    result.passes.push({visible:changed(before,after),background:after[0]===base[0],preserved,
      loaded:changed(base,before),next:changed(base,next),stopped:changed(base,stopped),released:changed(base,released)})
  }
  // A distant emitter can still contribute pixels. Compare both state paths
  // across prewarm, distant projection, edge overlap, reentry and expiration.
  async function visibility(unifiedState){
    const pool=await createBabylonEffectPool({engine,gl,runtime:window.effekseer,assetMap,unifiedState})
    const player=pool.create()
    const delayed={...clip,scale:5,frame:20,offset:15}
    await player.prepare([delayed],10,1)
    const counts=[]
    function show(x){
      const before=host()
      const wipe=engine.wipeCaches
      let wipes=0,submits=0
      engine.wipeCaches=function(...args){wipes++;return wipe.apply(this,args)}
      try{
        pool.drawBatch(()=>player.draw({width,height,x,y:0,zoom:1}),()=>submits++)
      }finally{engine.wipeCaches=wipe}
      if(wipes!==submits)throw Error('Empty batch touched host state')
      counts.push(submits)
      const image=pixels()
      if(!submits && changed(before,image))throw Error('Skipped draw changed output')
      return image
    }
    show(0)
    player.seek(35)
    const far=show(10000)
    player.seek(40)
    const edge=show(width/2+10)
    const visible=show(0)
    player.seek(80)
    show(0)
    await player.prepare([{...clip,frame:20,offset:15}],35,1)
    const distant=show(10000)
    await pool.dispose()
    return {counts,far,edge,visible,distant}
  }
  const reference=await visibility(false)
  const unified=await visibility(true)
  result.visibility=[reference.counts,unified.counts]
  result.reentry=['far','edge','visible','distant'].map(key=>changed(reference[key],unified[key]))
  result.overlap=changed(base,unified.edge)
  result.distantPixels=changed(base,unified.distant)
  // With a fixed seed the same logical frame must survive skipped draws.
  const burst=decode(await (await fetch('/config/skillEffects/演示示例/随机与噪声/03 环形爆散.toml')).text())
  async function comparePlayback(shared,useBurst){
    const options={engine,gl,runtime:window.effekseer,assetMap}
    const pool=shared && await createBabylonEffectPool(options)
    const player=pool?pool.create():await createBabylonEffectPlayer(options)
    const animation={...clip,sample:f=>({...clip,scale:30+2*f,rotation:3*f})}
    const prepare=frame=>useBurst?player.prepareEffect(burst,{},frame,{seed:1}):player.prepare([animation],frame,1)
    const draw=()=>{scene.render();player.draw({width,height,x:0,y:0,zoom:1})}
    async function run(stride){
      await prepare(0)
      for(let f=0;f<35;f+=stride){player.seek(f);draw()}
      player.seek(35)
      draw()
      return pixels()
    }
    try{
      const reference=await run(1)
      const diffs=[]
      for(const stride of [2,5])diffs.push(changed(reference,await run(stride)))
      await prepare(35)
      draw()
      diffs.push(changed(reference,pixels()))
      draw()
      diffs.push(changed(reference,pixels()))
      player.seek(44)
      player.seek(35)
      draw()
      diffs.push(changed(reference,pixels()))
      return {visible:changed(base,reference),diffs}
    }finally{await (pool||player).dispose()}
  }
  result.playback=[await comparePlayback(false,false),await comparePlayback(false,true),await comparePlayback(true,true)]
  const presets=await Promise.all(['辅助/复苏护盾','参数化/03 群体火球'].map(async name=>
    decode(await (await fetch('/config/skillEffects/演示示例/'+name+'.toml')).text())))
  const keys=['DEPTH_WRITEMASK','DEPTH_FUNC','DEPTH_TEST','CULL_FACE','CULL_FACE_MODE','BLEND',
    'BLEND_SRC_RGB','BLEND_DST_RGB','BLEND_SRC_ALPHA','BLEND_DST_ALPHA','BLEND_EQUATION_RGB',
    'BLEND_EQUATION_ALPHA','CURRENT_PROGRAM','FRAMEBUFFER_BINDING','ACTIVE_TEXTURE','VERTEX_ARRAY_BINDING',
    'UNPACK_COLORSPACE_CONVERSION_WEBGL','UNPACK_PREMULTIPLY_ALPHA_WEBGL',
    'TEXTURE_BINDING_2D','ARRAY_BUFFER_BINDING','ELEMENT_ARRAY_BUFFER_BINDING']
  const snapshot=()=>keys.map(key=>gl.getParameter(gl[key]))
  const setters=['depthMask','depthFunc','cullFace','blendFunc','blendFuncSeparate','blendEquation','blendEquationSeparate']
  const originalWrites=setters.map(key=>gl[key])
  let mirror=acquireWebGLStateMirror(gl)
  if(!mirror)throw Error('Mirror installation failed')
  result.mirrorChecks=0
  function checkMirror(){
    const state=mirror.read()
    if(!state || Object.keys(state).length!==9)throw Error('Mirror unavailable')
    for(const key in state){
      if(state[key]!==gl.getParameter(gl[key]))throw Error('Mirror mismatch '+key)
    }
    result.mirrorChecks++
  }
  checkMirror()
  const previous=mirror.read()
  gl.depthMask(false)
  gl.depthFunc(gl.GREATER)
  gl.cullFace(gl.FRONT)
  gl.blendFunc(gl.ONE,gl.ZERO)
  gl.blendEquation(gl.FUNC_SUBTRACT)
  checkMirror()
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ZERO)
  gl.blendEquationSeparate(gl.FUNC_ADD,gl.FUNC_REVERSE_SUBTRACT)
  checkMirror()
  gl.depthMask(previous.DEPTH_WRITEMASK)
  gl.depthFunc(previous.DEPTH_FUNC)
  gl.cullFace(previous.CULL_FACE_MODE)
  gl.blendFuncSeparate(previous.BLEND_SRC_RGB,previous.BLEND_DST_RGB,previous.BLEND_SRC_ALPHA,previous.BLEND_DST_ALPHA)
  gl.blendEquationSeparate(previous.BLEND_EQUATION_RGB,previous.BLEND_EQUATION_ALPHA)
  checkMirror()
  mirror.release()
  const timings=[]
  async function renderGroup(unifiedState,count,stateMirror=false){
    const pool=await createBabylonEffectPool({engine,gl,runtime:window.effekseer,assetMap,unifiedState,stateMirror})
    if(stateMirror)mirror=acquireWebGLStateMirror(gl)
    else if(setters.some((key,i)=>gl[key]!==originalWrites[i]))throw Error('Unexpected mirror installation')
    const players=[]
    for(let j=0;j<count;j++){
      const p=pool.create()
      await p.prepareEffect(presets[count===10?0:j%2],{},36,{seed:324+j})
      players.push(p)
    }
    const draw=(stats)=>pool.drawBatch(()=>players.forEach((player,j)=>player.draw({
      width,height,x:150-30*j,y:0,zoom:1,rotation:count===10?0:j*23,mirror:count!==10&&!!(j%3)
    })),undefined,stats)
    host()
    const wipe=engine.wipeCaches
    let wipes=0
    engine.wipeCaches=function(...args){wipes++;return wipe.apply(this,args)}
    try{
      if(unifiedState)measureQueries(draw,stateMirror?'mirror':'direct',stateMirror?0:9)
      else draw()
    }finally{engine.wipeCaches=wipe}
    if(wipes!==(unifiedState?1:count))throw Error('Unexpected cache wipes '+wipes)
    const output=pixels()
    if(stateMirror)checkMirror()
    if(changed(base,host()))throw Error('Host rendering changed')
    const methods=['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','drawRangeElements']
    const originals=methods.map(key=>gl[key])
    const stats=createRenderFrame()
    draw(stats)
    if(changed(output,pixels()))throw Error('Instrumentation changed output')
    if(!stats.calls || stats.submitted<count || stats.wipes!==wipes || stats.saves!==(unifiedState?1:0))
      throw Error('Unexpected diagnostics '+JSON.stringify(stats))
    if(methods.some((key,i)=>gl[key]!==originals[i]))throw Error('Draw hook leaked')
    host()
    if(unifiedState){
      const before=snapshot()
      const sentinel=Error('interrupted pass')
      try{pool.drawBatch(()=>{draw();throw sentinel},undefined,createRenderFrame())}catch(e){if(e!==sentinel)throw e}
      if(methods.some((key,i)=>gl[key]!==originals[i]))throw Error('Interrupted draw hook leaked')
      const after=snapshot()
      const leaks=keys.filter((_,i)=>before[i]!==after[i])
      if(leaks.length)throw Error('Leaked state '+leaks)
      host()
      draw()
      if(changed(output,pixels()))throw Error('Draw after interruption differs')
    }
    if(stateMirror){
      checkMirror()
      host()
      gl.depthMask(false)
      gl.depthFunc(gl.GREATER)
      gl.cullFace(gl.FRONT)
      gl.blendEquationSeparate(gl.FUNC_REVERSE_SUBTRACT,gl.FUNC_ADD)
      gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ZERO)
      const before=snapshot()
      draw()
      if(snapshot().some((v,i)=>before[i]!==v))throw Error('Custom host state changed')
      checkMirror()
      mirror.invalidate()
      host()
      const recovery=createRenderFrame()
      measureQueries(()=>draw(recovery),'invalidated',9)
      if(recovery.mirrorResyncs!==1 || changed(output,pixels()))throw Error('Automatic recovery failed')
      checkMirror()
      host()
      measureQueries(draw,'resumed',0)
      // Bypass the installed depthMask wrapper to simulate another renderer.
      const drift=(label,verify)=>{
        host()
        const actual=!gl.getParameter(gl.DEPTH_WRITEMASK)
        originalWrites[0].call(gl,actual)
        const record=createRenderFrame()
        record.verifyMirror=verify
        measureQueries(()=>draw(record),label,9)
        if(record.mirrorMismatches!==1 || record.lastMismatch!=='DEPTH_WRITEMASK' ||
          gl.getParameter(gl.DEPTH_WRITEMASK)!==actual || changed(output,pixels()))
          throw Error('Failed to restore actual state '+JSON.stringify(record))
        return record
      }
      if(!drift('drift',true).mirrorResyncs)throw Error('No drift recovery')
      if(!drift('repeat',false).mirrorFallbacks)throw Error('Repeated drift did not force direct reads')
      host()
      measureQueries(draw,'safe',9)
      if(!mirror.resync())throw Error('Cannot resync mirror')
      mirror.release()
      host()
      measureQueries(draw,'recovered',0)
    }
    if(benchmark && unifiedState){
      const samples=[]
      for(let i=0;i<56;i++){
        await new Promise(requestAnimationFrame)
        scene.render()
        const start=performance.now()
        draw()
        if(i>=6)samples.push(performance.now()-start)
      }
      timings.push({count,stateMirror,mean:samples.reduce((a,b)=>a+b)/samples.length,median:samples.sort((a,b)=>a-b)[25]})
    }
    await pool.dispose()
    if(setters.some((key,i)=>gl[key]!==originalWrites[i]))throw Error('Mirror hook leaked')
    return output
  }
  result.diffs=[]
  for(const count of [10,11]){
    const original=await renderGroup(false,count)
    const direct=await renderGroup(true,count)
    const mirrored=await renderGroup(true,count,true)
    result.diffs.push(changed(original,direct),changed(direct,mirrored))
  }
  result.timings=timings
  engine.dispose()

  // Keep deliberate context loss isolated from Babylon and the effect pool.
  const isolated=document.createElement('canvas')
  const testGl=isolated.getContext('webgl2')
  const loss=testGl?.getExtension('WEBGL_lose_context')
  if(loss){
    const handle=acquireWebGLStateMirror(testGl)
    const event=name=>new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('Missing '+name)),5000)
      isolated.addEventListener(name,e=>{
        e.preventDefault()
        clearTimeout(timeout)
        resolve()
      },{once:true})
    })
    try{
      testGl.depthMask(false)
      const lost=event('webglcontextlost')
      loss.loseContext()
      await lost
      if(handle.capture({})!==null)throw Error('Lost context supplied a snapshot')
      const restored=event('webglcontextrestored')
      await new Promise(resolve=>setTimeout(resolve,50))
      loss.restoreContext()
      await restored
      const stats=createRenderFrame()
      const state=handle.capture({},stats)
      if(!stats.mirrorResyncs || !state.DEPTH_WRITEMASK)throw Error('Stale snapshot after restore')
      result.contextRecovery=stats.statePath
    }finally{handle.release()}
  }else result.contextRecovery='unsupported'
  return result
}

app.whenReady().then(async()=>{
  const {createServer}=await import('vite')
  const server=await createServer({root:resolveRepoPath(),configFile:false,
    cacheDir:resolveRepoPath('node_modules/.cache/skill-render-vite'),
    server:{host:'127.0.0.1',port:1206,open:false,hmr:false},optimizeDeps:{noDiscovery:true},
    plugins:[{name:'effect-host',configureServer(s){
      s.middlewares.use('/probe',(_req,res)=>{
        res.setHeader('Content-Type','text/html')
        res.end('<canvas></canvas><script src="/resources/SkillEffects/runtime/effekseer.min.js"></script>')
      })
    }}]})
  try{
    await server.listen()
    const win=new BrowserWindow({show:false,webPreferences:{offscreen:true,backgroundThrottling:false}})
    win.webContents.on('console-message',d=>{if(!d.message.includes('Security Warning'))console.log(d.message.slice(0,240))})
    await win.loadURL(server.resolvedUrls.local[0]+'probe')
    const result=await win.webContents.executeJavaScript('('+probe.toString()+')('+Boolean(process.env.SKILL_EFFECT_NATIVE_GPU)+').catch(e=>{console.error(e.stack);throw e})')
    console.log(JSON.stringify(result))
    for(const {visible,diffs} of result.playback){
      assert.ok(visible>0)
      assert.deepEqual(diffs,[0,0,0,0,0])
    }
    assert.equal(result.mirrorChecks,12)
    assert.deepEqual(result.diffs,[0,0,0,0])
    assert.deepEqual(result.visibility,[[0,1,1,1,0,1],[0,1,1,1,0,1]])
    assert.deepEqual(result.reentry,[0,0,0,0])
    assert.ok(result.distantPixels>0)
    assert.ok(result.overlap>0)
    assert.ok(result.geometry>1000)
    for(const {visible,background,preserved,...errors} of result.passes){
      assert.ok(visible>100 && background && preserved)
      assert.deepEqual(errors,{loaded:0,next:0,stopped:0,released:0})
    }
  }finally{await server.close()}
  app.exit(0)
}).catch(error=>{console.error(error);app.exit(1)})
