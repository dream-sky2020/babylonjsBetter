import {createPlayer} from './player.js'
import {decode,encode,limits,makeClip} from './timeline.js'

const $=id=>document.getElementById(id)
const el=(tag,text,cls)=>{
  const node=document.createElement(tag)
  if(text!=null) node.textContent=text
  if(cls) node.className=cls
  return node
}
const clamp=(v,min,max)=>Math.max(min,Math.min(v,max))
const empty=()=>({version:1,fps:60,name:'未命名',length:480,clips:[]})
let doc=empty(), selected=-1, position=0, solo=null, soloPos=0, kind='effect', active, player
let playing=false, raf, token=0, opened='', savedText=encode(doc)
const assets=new Map(), past=[], future=[]
const current=()=>solo||doc
const cursor=()=>solo?soloPos:position
const notice=(s,error=false)=>{
  $('notice').textContent=s
  $('notice').classList.toggle('error',error)
}
function fail(e){notice(e.message||String(e),true);console.error(e)}
function pause(){
  ++token
  cancelAnimationFrame(raf)
  player?.silence()
  playing=false
  $('play').textContent='▶ 播放'
}
function showTime(){
  $('time').textContent=String(cursor()).padStart(3,'0')+' / '+current().length+' F'
  const needle=$('needle')
  if(needle){
    needle.style.left='calc(85px + (100% - 85px) * '+position/doc.length+')'
    needle.style.height=$('tracks').scrollHeight+'px'
  }
}
function setTime(n){
  const t=clamp(Math.round(n),0,current().length-1)
  if(solo) soloPos=t
  else position=t
  showTime()
}
async function preview(play=false) {
  pause()
  const id=token
  $('mode').textContent=solo?'素材预览':'时间轴预览'
  $('back').hidden=!solo
  if(!player) return
  if(play && cursor()>=current().length-1) setTime(0)
  notice('准备中…')
  try {
    if(play) await player.audio.resume()
    if(id!==token || !await player.prepare(current().clips,cursor()) || id!==token) return
    notice(solo?active.name:'就绪')
    if(!play || !current().clips.length) return
    const first=cursor(), start=player.schedule(first)
    playing=true
    $('play').textContent='Ⅱ 暂停'
    function tick(){
      if(id!==token) return
      try {
        const frame=first+Math.floor((player.audio.currentTime-start)*60)
        if(frame>=current().length){
          pause()
          if($('loop').checked){setTime(0);preview(true)}
          else {setTime(current().length-1);player.seek(cursor());notice('播放完成')}
          return
        }
        if(frame!==cursor()){setTime(frame);player.seek(cursor())}
        raf=requestAnimationFrame(tick)
      } catch(e){pause();fail(e)}
    }
    tick()
  } catch(e){if(id===token) fail(e)}
}
function jump(frame){
  pause()
  setTime(frame)
  preview()
}
$('play').onclick=()=>playing?pause():preview(true)
$('start').onclick=()=>jump(0)
$('prev').onclick=()=>jump(cursor()-1)
$('next').onclick=()=>jump(cursor()+1)
$('back').onclick=()=>{solo=null;jump(position)}

function mark(){
  past.push(structuredClone(doc))
  if(past.length>80) past.shift()
  future.length=0
}
function restore(stack,other){
  if(!stack.length) return
  other.push(doc)
  doc=stack.pop()
  selected=-1
  refresh()
}
$('undo').onclick=()=>restore(past,future)
$('redo').onclick=()=>restore(future,past)
function refresh(){
  solo=null
  position=clamp(position,0,doc.length-1)
  $('name').value=doc.name
  $('length').value=doc.length
  $('undo').disabled=!past.length
  $('redo').disabled=!future.length
  tracks()
  inspect()
  preview()
}
$('name').onchange=e=>{
  const name=e.target.value.trim()||'未命名'
  if(name!==doc.name){mark();doc.name=name;refresh()}
}
$('length').onchange=e=>{
  const length=clamp(Math.round(Number(e.target.value)),1,3600)
  if(doc.clips.some(c=>c.frame>=length)){notice('请先移动超出范围的片段',true);e.target.value=doc.length;return}
  mark()
  doc.length=length
  for(const c of doc.clips)c.duration=Math.min(c.duration,length-c.frame)
  refresh()
}
function credit(node,asset){
  node.replaceChildren()
  if(!asset) return
  const label=el(asset.url?'a':'b',asset.credit)
  if(asset.url){label.href=asset.url;label.target='_blank';label.rel='noopener'}
  node.append(label,el('div',asset.license))
}
function clipsFor(asset,start,length){
  const duration=Math.min(240,length-start)
  const list=[makeClip(asset,start,duration)]
  for(const sound of asset.sounds||[]){
    const frame=start+sound.frame
    if(frame<length) list.push({type:'sound',...sound,frame,duration:Math.min(240,length-frame)})
  }
  return list
}
function browse(asset){
  active=asset
  credit($('source'),asset)
  for(const row of $('library').children)row.classList.toggle('selected',row.dataset.path===asset.path)
  solo={length:240,clips:clipsFor(asset,0,240)}
  setTime(0)
  preview(true)
}
function add(asset){
  const list=clipsFor(asset,position,doc.length)
  if(doc.clips.length+list.length>128) return notice('最多 128 个片段',true)
  mark()
  selected=doc.clips.length
  doc.clips.push(...list)
  refresh()
  $('tracks').scrollTop=$('tracks').scrollHeight
}
function packs(){
  $('pack').replaceChildren(new Option('全部素材包',''))
  for(const name of new Set([...assets.values()].filter(a=>a.type).map(a=>a.pack))) $('pack').add(new Option(name,name))
  library()
}
function library(){
  const query=$('search').value.trim().toLowerCase()
  const list=[...assets.values()].filter(a=>a.type===kind && (!$('pack').value||a.pack===$('pack').value) &&
    (a.name+' '+a.credit).toLowerCase().includes(query))
  $('total').textContent=list.length+' 项'
  $('library').replaceChildren(...list.map(asset=>{
    const row=el('div',null,'entry')
    row.dataset.path=asset.path
    row.classList.toggle('selected',asset===active)
    const button=el('button',asset.name), plus=el('button','＋')
    button.title=asset.name
    button.append(el('small',asset.pack+(asset.sounds?' · 含音效':'')))
    button.onclick=()=>browse(asset)
    plus.title='添加到第 '+position+' 帧'
    plus.setAttribute('aria-label','添加 '+asset.name)
    plus.onclick=()=>add(asset)
    row.append(button,plus)
    return row
  }))
  if(!list.length) $('library').textContent='没有匹配素材'
}
$('search').oninput=$('pack').onchange=library
for(const button of document.querySelectorAll('[data-kind]'))button.onclick=()=>{
  kind=button.dataset.kind
  for(const b of document.querySelectorAll('[data-kind]')) b.classList.toggle('active',button===b)
  $('pack').value=''
  $('search').value=''
  library()
}
$('import').onclick=()=>$('files').click()
$('files').onchange=e=>{
  let count=0
  for(const file of e.target.files){
    const path='Local/'+file.webkitRelativePath
    const type=/\.efk(efc)?$/i.test(path)?'effect':/\.(ogg|wav|mp3)$/i.test(path)?'sound':null
    if(assets.has(path)) continue
    if(type) count++
    assets.set(path,{path,type,file,blob:URL.createObjectURL(file),name:file.name,pack:'本地导入',credit:'本地文件',license:'授权由你确认'})
  }
  e.target.value=''
  packs()
  if(count){$('pack').value='本地导入';$('search').value='';library();refresh()}
  notice('新增 '+count+' 项 · 同路径更新请刷新后重新导入')
}
function inspect(){
  const c=doc.clips[selected],box=$('inspector')
  box.replaceChildren()
  $('actions').hidden=!c
  credit($('credit'),assets.get(c?.path))
  if(!c){box.append(el('small','点击素材右侧的 ＋ 添加片段，选择时间轴上的片段可编辑参数。'));return}
  box.append(el('b',assets.get(c.path)?.name||c.path))
  for(const [k,[label,min,max]] of Object.entries(limits)){
    if(!(k in c))continue
    const line=el('label',label),input=el('input')
    input.id='param-'+k
    input.type='number'
    input.value=c[k]
    input.min=min
    input.max=k==='frame'?doc.length-1:k==='duration'?doc.length-c.frame:max
    input.onchange=()=>{
      mark()
      c[k]=clamp(Math.round(Number(input.value)),min,Number(input.max))
      c.duration=Math.min(c.duration,doc.length-c.frame)
      if(k==='frame')position=c.frame
      refresh()
    }
    line.append(input)
    box.append(line)
  }
  if(c.type==='effect'){
    const check=el('input'),label=el('label','水平镜像')
    check.type='checkbox'
    check.checked=c.mirror
    check.onchange=()=>{mark();c.mirror=check.checked;refresh()}
    label.append(check)
    box.append(label)
  }
}
$('duplicate').onclick=()=>{
  if(doc.clips.length>=128)return
  mark()
  const c={...doc.clips[selected]}
  c.frame=Math.min(doc.length-1,c.frame+10)
  c.duration=Math.min(doc.length-c.frame,c.duration)
  doc.clips.push(c)
  selected=doc.clips.length-1
  refresh()
}
$('remove').onclick=()=>{
  if(selected<0)return
  mark();doc.clips.splice(selected,1);selected=-1;refresh()
}
function tracks(){
  const box=$('tracks')
  const scroll=box.scrollTop
  box.replaceChildren()
  function lane(title,ruler=false){
    const row=el('div',null,ruler?'row ruler':'row'), area=el('div',null,'lane')
    row.append(el('span',title),area)
    box.append(row)
    area.onpointerdown=e=>{
      if(e.target.closest('.clip')) return
      const bounds=area.getBoundingClientRect()
      area.setPointerCapture(e.pointerId)
      const scrub=event=>{
        solo=null
        jump((event.clientX-bounds.left)/bounds.width*doc.length)
      }
      area.onpointermove=scrub
      area.onlostpointercapture=()=>{area.onpointermove=null}
      scrub(e)
    }
    return area
  }
  const ruler=lane('帧',true)
  for(let i=0;i<10;i++){
    const tick=el('span',Math.round(i*doc.length/10))
    tick.style.left=i*10+'%'
    ruler.append(tick)
  }
  for(const type of ['effect','sound']){
    let number=0
    const title=type==='effect'?'特效':'音效'
    doc.clips.forEach((c,i)=>{
      if(c.type!==type)return
      const area=lane(title+' '+ ++number)
      const name=assets.get(c.path)?.name||c.path
      const clip=el('div',name,'clip '+type+(selected===i?' selected':''))
      clip.append(el('i'))
      area.append(clip)
      const layout=()=>{
        clip.style.left=c.frame/doc.length*100+'%'
        clip.style.width=c.duration/doc.length*100+'%'
        clip.title=name+' · '+c.frame+'–'+(c.frame+c.duration-1)+' F'
      }
      layout()
      clip.onpointerdown=e=>{
        pause()
        const resize=e.target.tagName==='I', start=e.clientX
        const width=area.clientWidth, oldFrame=c.frame, oldDuration=c.duration
        let changed=false
        selected=i
        solo=null
        clip.setPointerCapture(e.pointerId)
        box.querySelector('.selected')?.classList.remove('selected')
        clip.classList.add('selected')
        inspect()
        clip.onpointermove=event=>{
          const delta=Math.round((event.clientX-start)*doc.length/width)
          if(!changed && !delta)return
          if(!changed) mark()
          changed=true
          if(resize)c.duration=clamp(oldDuration+delta,1,doc.length-c.frame)
          else c.frame=clamp(oldFrame+delta,0,doc.length-c.duration)
          layout()
          $('param-frame').value=c.frame
          $('param-duration').value=c.duration
        }
        clip.onlostpointercapture=()=>{
          clip.onpointermove=null
          if(!changed) position=clamp(position,c.frame,c.frame+c.duration-1)
          refresh()
        }
      }
    })
    if(!number)lane(title)
  }
  const needle=el('div')
  needle.id='needle'
  box.append(needle)
  box.scrollTop=scroll
  showTime()
}
const api='/api/skill-effects'
async function request(name,options){
  const response=await fetch(name?api+'?name='+encodeURIComponent(name):api,options)
  if(!response.headers.get('content-type')?.includes('application/json')) throw Error('项目服务不可用，可导出 TOML')
  const data=await response.json()
  if(!response.ok)throw Error(data)
  return data
}
async function listPresets(){
  const names=await request()
  $('saved').replaceChildren(new Option('打开配置',''),...names.map(n=>new Option(n,n)))
}
function replace(next,name=''){
  if(encode(doc)!==savedText && !confirm('当前配置有未保存的改动，仍要替换吗？')) return
  pause()
  doc=next
  savedText=encode(next)
  opened=name
  selected=doc.clips.length-1
  past.length=future.length=position=0
  refresh()
}
$('blank').onclick=()=>replace(empty())
$('save').onclick=async()=>{
  try {
    const raw=encode(doc),name=doc.name
    await request(name,{method:'PUT',headers:{'Content-Type':'application/toml',...(name===opened?{}:{'If-None-Match':'*'})},body:raw})
    savedText=raw
    opened=name
    await listPresets()
    notice('已保存 config/skillEffects/'+name+'.toml')
  }catch(e){fail(e)}
}
$('saved').onchange=async e=>{
  const name=e.target.value
  if(!name)return
  e.target.value=''
  try{replace(decode(await request(name)),name)}catch(error){fail(error)}
}
$('export').onclick=()=>{
  const raw=encode(doc)
  const link=el('a')
  link.href=URL.createObjectURL(new Blob([raw],{type:'application/toml'}))
  link.download=doc.name+'.toml'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),2000)
}
$('open').onclick=()=>$('toml').click()
$('toml').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file)return
  try{replace(decode(await file.text()))}catch(error){fail(error)}
}
document.addEventListener('keydown',e=>{
  if(e.target.matches('input,select,button'))return
  const keys={Space:'play',ArrowLeft:'prev',ArrowRight:'next',Delete:'remove'}
  const action=e.ctrlKey && e.key==='z'?'undo':keys[e.code]
  if(action){e.preventDefault();$(action).click()}
})
function bindBackdrop(stage){
  const background=$('background'), showActor=$('showActor')
  let hasImage=false
  background.value='checker'
  showActor.checked=false
  background.onchange=()=>{
    if(background.value==='custom' && !hasImage){
      background.value=background.dataset.previous||'checker'
      $('backgroundFile').click()
      return
    }
    background.dataset.previous=background.value
    stage.background(background.value)
  }
  showActor.onchange=()=>stage.showActor(showActor.checked)
  for(const [key,button] of [['background','chooseBackground'],['actor','chooseActor']]){
    const input=$(key+'File')
    $(button).onclick=()=>input.click()
    input.onchange=async()=>{
      const file=input.files[0]
      input.value=''
      if(!file)return
      try {
        if(!await stage.loadImage(key,file))return
        $(button).title=file.name
        if(key==='background'){
          hasImage=true
          background.value='custom'
          background.onchange()
        }else{
          showActor.disabled=false
          showActor.checked=true
          stage.showActor(true)
        }
        notice('已载入 '+file.name)
      }catch(e){fail(e)}
    }
  }
  $('stageOptions').disabled=false
}
async function init(){
  const response=await fetch('/skill-local/catalog.json')
  if(!response.ok)throw Error('未找到素材目录，请先导入样品')
  const data=await response.json()
  for(const asset of data)assets.set(asset.path,asset)
  player=await createPlayer(document.querySelector('canvas'),assets)
  bindBackdrop(player.backdrop)
  packs()
  const sample=data.find(a=>a.type==='effect' && a.name==='EE01_05_Rejuvenate')
  doc.name='Rejuvenate'
  doc.clips=clipsFor(sample,0,doc.length)
  selected=0
  position=0
  savedText=encode(doc)
  refresh()
  active=sample
  credit($('source'),sample)
  listPresets().catch(fail)
}
init().catch(fail)

