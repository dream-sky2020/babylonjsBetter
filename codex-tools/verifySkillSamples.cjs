const {resolveRepoPath}=require('./electronWorkspace.cjs')
const {app,BrowserWindow}=require('electron')
const fs=require('node:fs')
const assert=require('node:assert/strict')
app.setPath('userData',process.cwd())
app.commandLine.appendSwitch('use-angle','swiftshader')
app.commandLine.appendSwitch('enable-unsafe-swiftshader')
app.whenReady().then(async()=>{
 const {createServer}=await import('vite')
 const server=await createServer({root:resolveRepoPath(),configFile:false,cacheDir:resolveRepoPath('node_modules/.cache/editor-vite'),server:{host:'127.0.0.1',port:1203,open:false,hmr:false},optimizeDeps:{noDiscovery:true},
 plugins:[{name:'catalog-test',transformIndexHtml:{order:'pre',handler(html){return html.replace('<script type="module" src="./main.js"></script>','')}}}]})
 await server.listen()
 const win=new BrowserWindow({show:false,width:1480,height:950,webPreferences:{backgroundThrottling:false}})
 const wc=win.webContents
 wc.setAudioMuted(true)
 wc.on('console-message',d=>{if(!d.message.includes('Security Warning'))console.log(d.message.slice(0,180))})
 await win.loadURL(server.resolvedUrls.local[0]+'labs/standalone/skill-effect-editor-lab/index.html')
 const run=code=>wc.executeJavaScript(code,true)
 const results=await run(`(async()=>{
   const {createPlayer}=await import('./player.js')
   const {makeClip}=await import('./timeline.js')
   const list=await (await fetch('/resources/SkillEffects/catalog.json')).json()
   const p=await createPlayer(document.querySelector('canvas'),new Map(list.map(a=>[a.path,a])))
   const gl=p.gl, stage=p.backdrop
   function pixels(){
     const data=new Uint8Array(816*624*4)
     gl.readPixels(0,0,816,624,gl.RGBA,gl.UNSIGNED_BYTE,data)
     return data
   }
   if(gl.getContextAttributes().alpha) throw Error('Transparent surface')
   for(const [mode,gray] of [['black',0],['white',255],['gray',128]]){
     stage.background(mode)
     if(pixels().some((v,i)=>v!==(i%4===3?255:gray))) throw Error(mode)
   }
   stage.background('checker')
   const board=pixels()
   if(board[0]===board[24*4])throw Error('Checker missing')
   const image=async n=>(await fetch('/resources/SkillEffects/CC0/Effekseer01/Texture/'+n+'.png')).blob()
   await stage.loadImage('background',await image('Cloud01'))
   stage.background('custom')
   const custom=pixels()
   if(!custom.some((v,i)=>i%4!==3 && v>0))throw Error('Custom image missing')
   await stage.loadImage('actor',await image('Arrow'))
   stage.showActor(true)
   if(!pixels().some((v,i)=>v!==custom[i])) throw Error('Actor missing')
   stage.showActor(false)
   if(pixels().some((v,i)=>v!==custom[i]))throw Error('Actor toggle')
   await p.prepare([makeClip(list.find(a=>a.name==='Laser01'),0,240)],35)
   for(const [mode,gray] of [['black',0],['white',255],['gray',128]]){
     stage.background(mode)
     const rgb=pixels()
     if(rgb.some((v,i)=>i%4!==3 && v<gray-1)) throw Error('Dark fringe: '+mode)
     if(gray<255 && !rgb.some((v,i)=>i%4!==3 && v>gray+20)) throw Error('Invisible laser')
   }
   console.log('Opaque backgrounds, actor and Laser01 passed')
   const cure=list.find(a=>a.path==='CC0/tktk01/Cure2.efkefc')
   for(const mode of ['white','gray','checker','black']){
     await p.prepare([],0)
     stage.background(mode)
     const base=pixels()
     await p.prepare([makeClip(cure,0,240)],0)
     for(const frame of [5,15,25,35,45,55,70,90,110,130]){
       p.seek(frame)
       const rgb=pixels()
       let darker=0, brighter=0
       for(let i=0;i<rgb.length;i++){
         if(i%4===3) continue
         if(rgb[i]<base[i]-1) darker++
         if(rgb[i]>base[i]+5) brighter++
       }
       if(darker) throw Error('Cure2 dark fringe '+mode+' F'+frame+': '+darker)
       if(mode!=='white' && frame===15 && !brighter) throw Error('Cure2 invisible')
     }
     console.log('Cure2 '+mode+' passed')
   }
   stage.background('checker')
   const errors=[]
   let done=0
   for(const asset of list) {
     try{
       await p.prepare([makeClip(asset,0,240)],20)
       if(p.gl.getError())throw Error('GL error')
     } catch(e){errors.push([asset.path,String(e)]);console.error(asset.name+' '+String(e))}
     if(++done%50===0)console.log('checked '+done)
   }
   return {done,errors}
 })()`)
 fs.writeFileSync(resolveRepoPath('node_modules/.cache/editor-samples.json'),JSON.stringify(results,null,2))
 console.log('total',results.done,'failed',results.errors.length)
 assert.equal(results.errors.length,0)
 await server.close()
 app.exit(0)
}).catch(e=>{console.error(e);app.exit(1)})
