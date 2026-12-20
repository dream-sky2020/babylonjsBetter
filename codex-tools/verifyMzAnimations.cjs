const {resolveRepoPath} = require('./electronWorkspace.cjs')
const {app,BrowserWindow} = require('electron')
const fs = require('node:fs')
const assert = require('node:assert/strict')
app.setPath('userData',process.cwd())
app.commandLine.appendSwitch('use-angle','swiftshader')
app.commandLine.appendSwitch('enable-unsafe-swiftshader')
app.whenReady().then(async()=>{
  const {createServer} = await import('vite')
  const server = await createServer({root:resolveRepoPath(),configFile:false,cacheDir:resolveRepoPath("node_modules/.cache/mz-vite"),server:{host:'127.0.0.1',port:1197,open:false},optimizeDeps:{noDiscovery:true}})
  await server.listen()
  const win = new BrowserWindow({show:false,width:1380,height:900,webPreferences:{backgroundThrottling:false}})
  const wc = win.webContents
  wc.setAudioMuted(true)
  let forestRequests = 0
  wc.session.webRequest.onBeforeRequest({urls:['http://127.0.0.1/mz-local/img/battlebacks2/Forest.png']}, (_,done)=>{
    done({cancel: ++forestRequests === 1})
  })
  wc.on('console-message',details=>console.log(String(details.message).slice(0,250)))
  await win.loadURL(server.resolvedUrls.local[0]+'labs/standalone/mz-animation-lab/index.html')
  const run = code=>wc.executeJavaScript(code,true)
  await run(`window.m=document.querySelector('iframe').contentWindow;window.q=s=>document.querySelector(s);true`)
  const wait = async expr=>{
    for(let i=0;i<600;i++){
      if(await run(expr)) return
      await new Promise(r=>setTimeout(r,100))
    }
    throw Error(expr+' '+await run("q('output').textContent"))
  }
  await wait("!q('#play').disabled")
  assert.equal(forestRequests,2)
  assert.equal(await run('m.Graphics.app.stage.children.every(s=>s.visible && s.bitmap.isReady() && s.width>0 && s.height>0)'),true)
  await run("q('#scene').click();q('#target').click()")
  assert.equal(await run('m.Graphics.app.stage.children.every(s=>!s.visible)'),true)
  await run("q('#scene').click();q('#target').click()")
  assert.equal(await run('m.Graphics.app.stage.children.every(s=>s.visible)'),true)
  assert.equal(await run("document.querySelectorAll('nav button').length"),120)
  await run(`window.events=[];const audio=m.AudioManager;const orig=audio.playSe;audio.playSe=function(se){events.push([m.Graphics.frameCount,se.name]);orig.call(this,se)}; q('#play').click()`)
  await wait("m.Graphics.app.stage.children[3]?._frameIndex>=24")
  fs.writeFileSync(resolveRepoPath('node_modules/.cache/mz-preview.png'),(await wc.capturePage()).toPNG())
  await run("q('#stop').click();m.Graphics.stopGameLoop()")
  console.log(await run('events'))
  const data=JSON.parse(fs.readFileSync(resolveRepoPath('mz-local/data/Animations.json'))).filter(Boolean)
  const expected=data[65].soundTimings
  const actual=await run('events')
  assert.deepEqual(actual.map(([f,n])=>[f-actual[0][0],n]),expected.map(t=>[t.frame-expected[0].frame,t.se.name]))
  const sounds=[...new Set(data.flatMap(a=>a.soundTimings.map(t=>t.se.name)))]
  await run(`Promise.all(${JSON.stringify(sounds)}.map(async n=>m.WebAudio._context.decodeAudioData(await (await fetch('/mz-local/audio/se/'+n+'.ogg')).arrayBuffer()).then(()=>true))).then(x=>x.length)`)
  await run(`window.effects=${JSON.stringify(data.map(a=>a.effectName))}.map(n=>m.EffectManager.load(n));true`)
  await wait('effects.every(e=>e.isLoaded)')
  const timingCounts = await run(`(async()=>{
    const animations = m.JSON.parse(await (await fetch('/mz-local/data/Animations.json')).text()).filter(Boolean)
    return animations.map(a=>{
      const sprite = new m.Sprite_Animation()
      sprite.setup([],a,false,0,null)
      const result=[]
      m.AudioManager.playSe = se=>result.push([sprite._frameIndex,se.name,se.volume,se.pitch,se.pan])
      for (;sprite._frameIndex<=sprite._maxTimingFrames;sprite._frameIndex++) sprite.processSoundTimings()
      sprite.destroy()
      return result
    })
  })()`)
  assert.deepEqual(timingCounts,data.map(a=>a.soundTimings.map(({frame,se})=>[frame,se.name,se.volume,se.pitch,se.pan]).sort((a,b)=>a[0]-b[0])))
  await run("q('nav button').click();q('#stop').click()")
  assert.equal(await run('m.AudioManager._seBuffers.length'),0)
  console.log('Verified effects and audio',data.length,sounds.length)
  await server.close()
  app.exit(0)
}).catch(e=>{console.error(e);app.exit(1)})
