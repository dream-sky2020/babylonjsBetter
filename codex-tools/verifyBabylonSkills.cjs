const {resolveRepoPath} = require('./electronWorkspace.cjs')
const {app,BrowserWindow} = require('electron')
const fs = require('node:fs')
const assert = require('node:assert/strict')
app.setPath('userData',process.cwd())
app.commandLine.appendSwitch('use-angle','swiftshader')
app.commandLine.appendSwitch('enable-unsafe-swiftshader')
app.whenReady().then(async()=>{
  const {createServer} = await import('vite')
  const server = await createServer({
    root:resolveRepoPath(),configFile:false,cacheDir:resolveRepoPath('node_modules/.cache/skill2d-vite'),
    server:{host:'127.0.0.1',port:1198,open:false,hmr:false},
    optimizeDeps:{noDiscovery:true},
    plugins:[{name:'inspect-stage',transform(code,id){
      if(id.endsWith('/babylon-skill-animation-lab/main.js'))
        return code.replace('const {player} = stage','window.stage = stage; const {player} = stage')
    }}]
  })
  await server.listen()
  const win = new BrowserWindow({show:false,width:1380,height:900,webPreferences:{backgroundThrottling:false}})
  const wc = win.webContents
  wc.setAudioMuted(true)
  wc.on('console-message',details=>console.log(String(details.message).slice(0,320)))
  const forbidden = []
  wc.session.webRequest.onBeforeRequest((details,done)=>{
    if (/\/(pixi|rmmz_)[^/]*\.js/i.test(details.url)) forbidden.push(details.url)
    done({})
  })
  await win.loadURL(server.resolvedUrls.local[0]+'labs/standalone/babylon-skill-animation-lab/index.html')
  const run = code=>wc.executeJavaScript(code,true)
  await run("window.q=s=>document.querySelector(s);true")
  for(let i=0;i<500;i++){
    const status = await run("q('output').textContent")
    if(status==='就绪') break
    if(status!=='载入中…'||i===499) throw Error(status)
    await new Promise(r=>setTimeout(r,100))
  }
  assert.equal(await run("document.querySelectorAll('nav button').length"),120)
  const snap=async name=>fs.writeFileSync(resolveRepoPath('node_modules/.cache/skill2d-'+name+'.png'),(await wc.capturePage()).toPNG())
  await snap('idle')
  await run("window.p=stage.player;window.data=[];true")
  await run(`fetch('/mz-local/data/Animations.json').then(r=>r.json()).then(a=>{data=a.filter(Boolean)})`)
  await run(`(async()=>{
    q('nav button').click();q('nav button[value=\"66\"]').click()
    q('#stop').click()
    const draw=p.draw.bind(p)
    let point
    p.draw=target=>{point=target;draw(target)}
    const rect=q('canvas').getBoundingClientRect()
    q('canvas').dispatchEvent(new MouseEvent('click',{clientX:rect.left+100,clientY:rect.top+100}))
    q('#play').click()
    await new Promise((resolve,reject)=>{
      const end=performance.now()+10000
      function check(){
        if(p.frame>0 && p.clip.animation.id===66) resolve()
        else if(performance.now()>end) reject(Error(q('output').textContent))
        else requestAnimationFrame(check)
      }
      check()
    })
    if(point.x>=200 || point.y>=200) throw Error('Target did not move')
    q('canvas').dispatchEvent(new MouseEvent('dblclick'))
    if(point.x!==408 || point.y!==312) throw Error('Target did not reset')
    q('#stop').click()
    if(p.handle || p.sources.size) throw Error('Stop failed')
    await p.play(data[65],false)
    while(p.frame<21)p.tick()
    stage.render()
  })()`)
  await snap('fire')
  console.log('Checking full catalog')
  const results=await run(`(async()=>{
    const checks=[]
    const events=[]
    const emit=p.emit.bind(p)
    p.emit=(se,buffer)=>{events.push([p.frame,se.name,se.volume,se.pitch,se.pan]);emit(se,buffer)}
    for(const a of data){
      p.stop()
      events.length=0
      const clip=await p.prepare(a)
      p.begin(clip,false)
      let drawn=false
      let flashEnd=0, flash
      while(p.handle && p.frame<1200){
        for(const cue of a.flashTimings){
          if(cue.frame===p.frame-1){
            flash=cue
            flashEnd=cue.frame+cue.duration
          }
        }
        const alpha = flashEnd>p.frame ? (flashEnd-p.frame)/flash.duration*flash.color[3]/255 : 0
        if(Math.abs(p.flash[3]-alpha)>1e-6) throw Error('Flash mismatch '+a.id+' at '+p.frame)
        if(!drawn && p.frame>=10 && p.handle.exists){
          stage.render()
          drawn=true
        }
        p.tick()
      }
      if(p.handle || !drawn || p.gl.getError()) throw Error('Render failed '+a.id+' frame '+p.frame)
      checks.push(events.slice())
      if(a.id%20===0) console.log('Checked '+a.id)
    }
    p.stop()
    stage.render()
    return checks
  })()`)
  const catalog=JSON.parse(fs.readFileSync(resolveRepoPath('mz-local/data/Animations.json'))).filter(Boolean)
  assert.deepEqual(results,catalog.map(a=>a.soundTimings.map(({frame,se})=>[frame,se.name,se.volume,se.pitch,se.pan]).sort((a,b)=>a[0]-b[0])))
  assert.deepEqual(forbidden,[])
  console.log('Verified',results.length,'animations,',results.flat().length,'cues')
  await server.close()
  app.exit(0)
}).catch(e=>{console.error(e);app.exit(1)})


