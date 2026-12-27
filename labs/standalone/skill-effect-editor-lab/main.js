import {setupLayout} from './layout.js'
import {freshSeed,validSeed} from './effectRandom.js'
import {createEffectPlan} from './effectPlan.js'
import {createScriptEditor} from './scriptEditor.js'
import {createLibrary} from './presetLibrary.js'
import {createViewport} from './viewport.js'
import {createTracks} from './tracks.js'
import {createPlayer,root} from './player.js'
import {decode,encode,limits,makeClip,MAX,extent,end,readTime,timecode,cut,place,nextGap,retime} from './timeline.js'

const $=id=>document.getElementById(id)
const el=(tag,text,cls)=>{
  const node=document.createElement(tag)
  if(text!=null) node.textContent=text
  if(cls) node.className=cls
  return node
}
const clamp=(v,min,max)=>Math.max(min,Math.min(v,max))
const empty=()=>({version:1,fps:60,name:'未命名',length:480,tracks:{effect:[true],sound:[true]},clips:[]})
let doc=empty(), selected=-1, position=0, solo=null, soloPos=0, kind='effect', active, player
let playing=false, raf, token=0, savedText=encode(doc)
const assets=new Map(), past=[], future=[]
let generated, timelineSeed=1, pausedAtStart=false
const seedField=$('effectSeed'), seedLock=$('seedLocked')
try{
  seedLock.checked=localStorage.getItem('skill.seed.lock')!=='off'
  timelineSeed=validSeed(Number(localStorage.getItem('skill.seed')??1))
}catch{}
function rememberSeed(){
  try{
    localStorage.setItem('skill.seed.lock',seedLock.checked?'on':'off')
    localStorage.setItem('skill.seed',String(current().seed??timelineSeed))
  }catch{}
}
seedLock.onchange=rememberSeed
function replaySeed(seed){
  if(solo?.preset){
    const data=solo.source
    solo={...data,source:data,...planFor(data,{},seed)}
    setTime(0)
    preview(true)
  }else if(!solo){
    timelineSeed=seed
    position=0
    refresh(true)
  }
}
seedField.onchange=()=>{
  try{
    const seed=validSeed(seedField.valueAsNumber)
    replaySeed(seed)
    rememberSeed()
  }catch(e){seedField.value=current().seed;notice(e.message,true)}
}
seedField.onkeydown=e=>{if(e.key==='Enter')seedField.blur()}
$('reroll').onclick=()=>{replaySeed(freshSeed(current().seed));rememberSeed()}
function restart(){
  if(!seedLock.checked&&(!solo||solo.preset))replaySeed(freshSeed(current().seed))
  else {setTime(0);preview(true)}
}
const current=()=>solo||generated||doc
const cursor=()=>solo?soloPos:position
// Sample the original simulation at the preview rate. Web Audio keeps its own clock.
const sourceFrame=()=>solo?.rate?Math.floor(soloPos*solo.rate/100):cursor()
function setupSpeed(input){
  input.type='number'
  input.min=limits.speed[1]/100
  input.max=limits.speed[2]/100
  input.step='0.01'
}
const rateKey='skill-effect-editor.previewRate'
const rememberSpeed=$('rememberSpeed')
let previewRate=100
try{
  const saved=localStorage.getItem(rateKey)
  rememberSpeed.checked=saved!=='off'
  const rate=Number(saved)
  if(Number.isInteger(rate)&&rate>=limits.speed[1]&&rate<=limits.speed[2])previewRate=rate
}catch{ /* Browser storage may be disabled. Keep the in-page preference. */ }
function rememberRate(rate){
  previewRate=rememberSpeed.checked?rate:100
  try{localStorage.setItem(rateKey,rememberSpeed.checked?String(rate):'off')}
  catch{notice('浏览器无法保存设置，仅本页有效',true)}
}
rememberSpeed.onchange=()=>rememberRate(solo?.rate??100)
setupSpeed($('soloSpeed'))
function speedPercent(input){
  const value=Math.round(Number(input.value)*100)
  if(!Number.isInteger(value)||value<limits.speed[1]||value>limits.speed[2])
    throw Error('倍速范围为 '+input.min+'×–'+input.max+'×')
  return value
}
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

let view, scrubRAF, workspace
const fmt=n=>$('unit').value==='frames'?String(n):timecode(n)
const timeHelp='可输入帧数、秒数（2.5s）或 分:秒:帧（00:02:30）'
function timeField(input,frames){
  input.value=fmt(frames)
  input.title=timeHelp+' · '+frames+' 帧'
  input.onkeydown=e=>{if(e.key==='Enter') input.blur()}
  input.onfocus=()=>input.select()
}
function showTime(){
  const length=current().length
  $('time').textContent=cursor()+' F · '+timecode(cursor())+' / '+(current().open?'持续播放':timecode(length))
  $('soloRange').hidden=!solo
  $('soloRate').hidden=!solo?.rate
  $('soloRange').max=length-1
  $('soloRange').value=cursor()
  if(document.activeElement!==$('position'))timeField($('position'),position)
  const c=doc.clips[selected]
  $('split').disabled=!c||position<=c.frame||position>=end(c)
  view?.moveHead(playing&&!solo)
  workspace?.overlay()
}
function editTime(input,value,min,max,commit){
  try{
    const frames=readTime(input.value)
    if(frames<min||frames>max)throw Error('允许范围 '+min+'–'+max+' 帧')
    commit(frames)
  }catch(e){timeField(input,value);notice(e.message,true)}
}
function showDuration(){
  timeField($('length'),doc.length)
  $('hint').textContent='60 FPS · '+doc.length+' 帧 · '+timecode(doc.length)
}

function setTime(n){
  const t=clamp(Math.round(n),0,current().length-1)
  if(solo) soloPos=t
  else position=t
  showTime()
}
$('instanceList').ontoggle=()=>{
  if(!$('instanceList').matches(':popover-open'))return
  const rows=current().clips.map((c,i)=>{
    const v=c.sample?.(clamp(cursor(),c.frame,end(c)-1))??c
    return [i+1,c.track,c.frame,c.duration,v.x,v.y,v.scale].map(n=>String(n==null?'–':+n.toFixed(1)).padStart(7)).join(' ')
  })
  $('instanceList').textContent=['   序号     轨道     开始     时长       X       Y    缩放%',...rows].join('\n')
}
async function preview(play=false) {
  // A seek/rebuild ends the pause session, including an explicit jump to frame zero.
  pausedAtStart=false
  pause()
  const id=token
  if(inspectedPreview!==solo?.preset)inspect()
  $('mode').textContent=solo?.preset?'配置预览':solo?'素材预览':'时间轴预览'
  $('back').hidden=!solo
  $('simulate').disabled=!!solo
  $('seedTools').hidden=!!solo&&!solo.preset
  seedField.value=current().seed??timelineSeed
  $('instanceCount').hidden=!(solo?.preset||(!solo&&doc.version===2))
  $('instanceCount').textContent=current().clips.length+' 实例'
  workspace?.overlay()
  if(!player) return
  if(play && !current().open && cursor()>=current().length-1) setTime(0)
  if(solo?.rate && cursor()===0){
    solo.audioPos=0
    if(!solo.open)solo.length=Math.max(Math.ceil(solo.sourceLength*100/solo.rate),solo.audioLength)
    showTime()
  }
  notice('准备中…')
  try {
    if(play) await player.audio.resume()
    const visible=current().clips
    if(id!==token || !await player.prepare(visible,sourceFrame(),current().seed) || id!==token) return
    notice(solo?.preset?solo.name:solo?active.name:'就绪')
    if(!play || !current().clips.length) return
    const first=cursor(), start=player.schedule(solo?.audioPos??first)
    if(solo?.rate)solo.clock={first,start,audioStart:solo.audioPos}
    playing=true
    $('play').textContent='Ⅱ 暂停'
    function tick(){
      if(id!==token) return
      try {
        const clock=solo?.clock
        const now=player.audio.currentTime
        const frame=clock?clock.first+Math.floor((now-clock.start)*60):first+Math.floor((now-start)*60)
        if(clock)solo.audioPos=clock.audioStart+Math.floor((now-start)*60)
        if(solo?.open && frame>=solo.length-1)solo.length=frame+60
        if(frame>=current().length){
          pause()
          if($('loop').checked)restart()
          else {setTime(current().length-1);player.seek(sourceFrame());notice('播放完成')}
          return
        }
        if(frame!==cursor()){
          setTime(frame)
          player.seek(sourceFrame())
          if(solo?.open && player.finished()){
            solo.sourceLength=sourceFrame()+1
            solo.length=frame+1
            solo.open=false
            pause()
            showTime()
            if($('loop').checked){setTime(0);preview(true)}
            else notice('播放完成')
            return
          }
        }
        raf=requestAnimationFrame(tick)
      } catch(e){pause();fail(e)}
    }
    tick()
  } catch(e){if(id===token) fail(e)}
}
$('position').onchange=e=>editTime(e.target,position,0,(generated?.length??doc.length)-1,n=>{solo=null;jump(n);view.moveHead(true)})
$('unit').onchange=()=>{showTime();showDuration();inspect();view.render()}
$('end').onclick=()=>{jump(current().length-1);view.moveHead(true)}
$('soloRange').oninput=e=>jump(+e.target.value)
$('soloSpeed').onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
$('soloSpeed').onchange=e=>{
  if(!solo?.rate)return
  try{
    const rate=speedPercent(e.target)
    const next=Math.round(soloPos*solo.rate/rate)
    rememberRate(rate)
    solo.rate=rate
    e.target.value=rate/100
    solo.length=Math.max(solo.open?next+600:Math.ceil(solo.sourceLength*100/rate),
      next+Math.max(0,solo.audioLength-solo.audioPos))
    setTime(next)
    if(playing){
      solo.clock.first=soloPos
      solo.clock.start=player.audio.currentTime
    }else preview()
  }catch(error){e.target.value=solo.rate/100;notice(error.message,true)}
}
function jump(frame){
  pause()
  setTime(frame)
  if(solo?.rate)solo.audioPos=soloPos
  preview()
}
$('play').onclick=()=>{
  if(playing){pausedAtStart=cursor()===0;pause();return}
  if(!pausedAtStart&&(cursor()===0||cursor()>=current().length-1)&&(!solo||solo.preset))restart()
  else preview(true)
  pausedAtStart=false
}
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
  if(scripts.dirty()&&!confirm("放弃尚未应用的脚本草稿？"))return
  other.push(doc)
  // Saving metadata or switching to a copy must not be undone by a timeline edit.
  const state=stack.pop()
  const {clips,tracks,length,version}=state
  doc={...doc,clips,tracks,length,version}
  for(const k of ['inputs','initScript']){
    if(k in state)doc[k]=state[k]
    else delete doc[k]
  }
  scripts.reset()
  selected=-1
  refresh()
}
$('undo').onclick=()=>restore(past,future)
$('redo').onclick=()=>restore(future,past)
function planFor(data,inputs,seed=timelineSeed){
  const status=$('scriptStatus')
  status.hidden=true
  status.textContent=''
  return createEffectPlan(data,inputs,{seed,preview:true,onError:message=>{
    status.hidden=false
    if(!status.textContent.includes(message))status.textContent+=message+'\n'
  }})
}
const scripts=createScriptEditor({
  seed:()=>timelineSeed,
  doc:()=>doc,mark,refresh,warn:message=>notice(message,true),
  replay(){position=0;refresh(true)}
})
function refresh(play=false){
  solo=null
  generated=planFor(doc,scripts.inputs())
  position=clamp(position,0,generated.length-1)
  $('name').value=doc.name
  presets.render()
  showDuration()
  $('undo').disabled=!past.length
  $('redo').disabled=!future.length
  view.render()
  showTime()
  inspect()
  preview(play)
}
$('name').onchange=e=>{
  const name=e.target.value.trim()||'未命名'
  if(name!==doc.name){doc.name=name;refresh()}
}
$('length').onchange=e=>editTime(e.target,doc.length,1,MAX,length=>{
  if(length<extent(doc))throw Error('请先裁短片段，当前最短为 '+extent(doc)+' 帧')
  if(length!==doc.length){mark();doc.length=length;refresh()}
  showDuration()
})
function credit(node,asset){
  node.replaceChildren()
  if(!asset) return
  const label=el(asset.url?'a':'b',asset.credit)
  if(asset.url){label.href=asset.url;label.target='_blank';label.rel='noopener'}
  node.append(label,el('div',asset.license))
}
async function clipsFor(asset,start,soloMode,id){
  const list=[makeClip(asset,start,1)]
  for(const sound of asset.sounds||[]){
    list.push({type:'sound',...sound,frame:start+sound.frame,offset:0})
  }
  const resources=await Promise.all(list.map(c=>player.load(assets.get(c.path))))
  if(token!==id)return
  let open=false
  for(const [index,c] of list.entries()){
    const n=player.measure(c,resources[index])
    if(n===null){
      open=true
      c.duration=soloMode?Infinity:Math.max(600,doc.length-start)
    }else c.duration=n
  }
  return {clips:list,open,length:open?600:Math.max(...list.map(end))}
}
async function browse(asset){
  pause()
  const id=token
  active=asset
  credit($('source'),asset)
  for(const row of $('library').children)row.classList.toggle('selected',row.dataset.path===asset.path)
  notice('读取完整素材…')
  try{
    await player.audio.resume()
    const result=await clipsFor(asset,0,true,id)
    if(!result)return
    solo=result
    if(asset.type==='effect'){
      solo.rate=previewRate
      solo.sourceLength=solo.clips[0].duration
      solo.audioLength=Math.max(0,...solo.clips.slice(1).map(end))
      solo.audioPos=0
      $('soloSpeed').value=previewRate/100
    }
    setTime(0)
    preview(true)
  }catch(e){if(id===token)fail(e)}
}
async function add(asset,start=position,track){
  pause()
  const id=token
  try{
    const result=await clipsFor(asset,start,false,id)
    if(!result)return
    if(doc.clips.length+result.clips.length>128) return notice('最多 128 个片段',true)
    const next=structuredClone(doc)
    const first=result.clips[0]
    const activeClip=doc.clips[selected]
    const lane=track??(activeClip?.type===asset.type?activeClip.track:1)
    for(const c of result.clips){
      if(c!==first)c.frame+=first.frame-start
      place(next,c,c===first?lane:undefined)
      if(end(c)>MAX)return notice('片段超出一小时，请前移播放头',true)
      next.clips.push(c)
    }
    mark()
    selected=doc.clips.length
    doc.tracks=next.tracks
    doc.clips.push(...result.clips)
    position=first.frame
    doc.length=Math.max(doc.length,extent(doc))
    refresh()
    view.moveHead(true)
    $('tracks').querySelector('.clip.selected')?.scrollIntoView({block:'nearest',inline:'nearest'})
    if(first.frame!==start)$('hint').textContent='原位置空间不足，已顺延至 '+fmt(first.frame)
    else if(result.open)$('hint').textContent='持续发射或未测到结尾 · 已设可编辑时长'
  }catch(e){if(id===token)fail(e)}
}

function packs(){
  $('pack').replaceChildren(new Option('全部素材包',''))
  for(const name of new Set([...assets.values()].filter(a=>a.type).map(a=>a.pack))) $('pack').add(new Option(name,name))
  library()
}
function library(){
  const preset=kind==='preset'
  $('libraryTitle').textContent=preset?'配置库':'素材库'
  for(const node of document.querySelectorAll('aside > :is(#search,#pack,.library-head,#library,#import,small,#source)'))node.hidden=preset
  for(const id of ['presetTools','presetTree','presetInfo'])$(id).hidden=!preset
  if(preset){presets.render();return}
  const query=$('search').value.trim().toLowerCase()
  const list=[...assets.values()].filter(a=>a.type===kind && (!$('pack').value||a.pack===$('pack').value) &&
    (a.name+' '+a.credit).toLowerCase().includes(query))
  $('total').textContent=list.length+' 项'
  $('library').replaceChildren(...list.map(asset=>{
    const row=el('div',null,'entry')
    row.dataset.path=asset.path
    row.classList.toggle('selected',asset===active)
    const button=el('button'), plus=el('button','＋')
    const hasSound=!!asset.sounds?.length
    row.classList.toggle('has-sound',hasSound)
    button.title=asset.name+' · '+asset.pack+(hasSound?' · 含音效':'')
    button.append(el('span',asset.name),el('small',asset.pack))
    view.bindAsset(button,asset,()=>browse(asset))
    plus.title='添加到时间轴播放头位置'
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
  if(kind==='preset')presets.reload().catch(e=>notice(e.message,true))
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
const collapsedGroups=new Set()
function propertyGroup(box,title){
  const group=el('details')
  group.open=!collapsedGroups.has(title)
  const fields=el('div',null,'fields')
  group.append(el('summary',title),fields)
  group.ontoggle=()=>{
    if(!group.isConnected)return
    if(group.open)collapsedGroups.delete(title)
    else collapsedGroups.add(title)
  }
  box.append(group)
  return fields
}
let inspectedPreview
function inspect(){
  inspectedPreview=solo?.preset
  const configPreview=solo?.preset?solo:null
  const c=configPreview?null:doc.clips[selected],box=$('inspector')
  box.replaceChildren()
  $('inspectorTitle').textContent=c?'片段属性':'配置属性'
  $('configPanel').hidden=!!c
  $('actions').hidden=$('natural').hidden=!c
  const asset=assets.get(c?.path)
  $('trackInfo').textContent=c?(c.type==='effect'?'特效':'音效')+'轨 '+c.track:''
  $('assetInfo').hidden=!c
  $('assetPath').textContent=c?.path??''
  credit($('credit'),asset)
  if(!c){
    $('trackInfo').textContent=configPreview?'仅预览':'当前时间轴'
    presets.inspect(configPreview)
    if(!configPreview)scripts.render(box)
    return
  }
  box.append(el('b',asset?.name||c.path))
  const timing=propertyGroup(box,'时间与播放')
  const params=propertyGroup(box,c.type==='effect'?'空间变换':'音频参数')
  if(c.type==='effect')params.classList.add('spatial')
  for(const [k,[label,min,max]] of Object.entries(limits)){
    if(!(k in c)||k==='pitch'||k==='speed')continue
    const line=el('label',label),input=el('input')
    input.id='param-'+k
    const isTime=['frame','duration','offset'].includes(k)
    const apply=n=>{
      if(n===c[k])return
      const candidate={...c,[k]:n}
      if(isTime && doc.clips.some(b=>b!==c && b.type===c.type && b.track===c.track && b.frame<end(candidate) && end(b)>candidate.frame))
        throw Error('同轨片段会重叠，请先移开片段或换轨')
      mark()
      c[k]=n
      doc.length=Math.max(doc.length,end(c))
      if(k==='frame')position=c.frame
      refresh()
      if(k==='frame')view.moveHead(true)
    }
    if(isTime){
      timeField(input,c[k])
      const bound=k==='frame'?MAX-c.duration:k==='duration'?MAX-c.frame:max
      input.onchange=()=>editTime(input,c[k],min,bound,apply)
    }else{
      input.type='number'
      input.value=c[k]
      input.min=min
      input.max=max
      input.onchange=()=>apply(clamp(Math.round(Number(input.value)),min,max))
    }
    line.append(input)
    const group=isTime?timing:params
    group.append(line)
  }
  if(c.type==='effect'){
    const speed=el('input'),rate=el('label','播放倍速 ×')
    speed.id='param-speed'
    setupSpeed(speed)
    speed.value=c.speed/100
    speed.onchange=()=>{
      try{
        const value=speedPercent(speed)
        if(value===c.speed)return
        const changed=retime(c,value)
        mark()
        Object.assign(c,changed)
        if(nextGap(doc,c,c.track,c.frame)!==c.frame)place(doc,c)
        doc.length=Math.max(doc.length,end(c))
        position=clamp(position,c.frame,end(c)-1)
        refresh()
        view.moveHead(true)
      }catch(e){speed.value=c.speed/100;notice(e.message,true)}
    }
    rate.append(speed)
    timing.append(rate)
    const check=el('input'),label=el('label','水平镜像')
    check.type='checkbox'
    check.checked=c.mirror
    check.onchange=()=>{mark();c.mirror=check.checked;refresh()}
    label.append(check)
    params.append(label)
    scripts.render(box,c)
  }
}
$('duplicate').onclick=()=>{
  if(doc.clips.length>=128)return
  const c={...doc.clips[selected]}
  if(c.id)c.id=crypto.randomUUID()
  c.frame=nextGap(doc,c,c.track,end(c))
  if(end(c)>MAX)return notice('复制后超出一小时',true)
  mark()
  doc.length=Math.max(doc.length,end(c))
  doc.clips.push(c)
  selected=doc.clips.length-1
  refresh()
}
$('remove').onclick=()=>{
  if(selected<0||solo?.preset)return
  mark();doc.clips.splice(selected,1);selected=-1;refresh()
}
$('natural').onclick=async()=>{
  const c=doc.clips[selected]
  pause()
  const id=token
  try{
    const resource=await player.load(assets.get(c.path))
    if(id!==token)return
    const n=player.measure(c,resource)
    if(n===null||c.frame+n>MAX){
      await preview()
      return notice('未测到有限时长或超出一小时，请手动设置片段时长',true)
    }
    mark()
    c.offset=0
    c.duration=n
    if(nextGap(doc,c,c.track,c.frame)!==c.frame)place(doc,c)
    doc.length=Math.max(doc.length,end(c))
    position=c.frame
    refresh()
    view.moveHead(true)
  }catch(e){fail(e)}
}
$('split').onclick=()=>{
  const c=doc.clips[selected]
  if(!c||position<=c.frame||position>=end(c))return
  if(doc.clips.length>=128)return notice('最多 128 个片段',true)
  mark()
  doc.clips.splice(++selected,0,cut(c,position))
  refresh()
}
function setupTracks(){
  view=createTracks({
    get length(){return generated?.length??doc.length}, get doc(){return doc}, get selected(){return selected}, get position(){return position},
    mark, asset:path=>assets.get(path),load:a=>player.load(a),
    add,notice,
    toggle(type,i){mark();doc.tracks[type][i]=!doc.tracks[type][i];refresh()},
    lane(type,index){
      const flags=doc.tracks[type]
      if(index===undefined){
        if(flags.length>=128)return notice('最多 128 条同类轨道',true)
        mark()
        flags.push(true)
      }else{
        mark()
        flags.splice(index,1)
        for(const c of doc.clips)if(c.type===type && c.track>index+1)c.track--
      }
      refresh()
      if(index===undefined)$('tracks').querySelector('[data-type="'+type+'"][data-track="'+flags.length+'"]')?.parentElement.scrollIntoView({block:'nearest'})
    },
    select(i){pause();selected=i;solo=null;inspect();showTime()},
    dragInfo(c){
      showDuration()
      for(const key of ['frame','duration','offset'])timeField($('param-'+key),c[key])
      $('hint').textContent=fmt(c.frame)+' → '+fmt(end(c))+' · '+c.duration+' 帧'
    },
    done(c,changed){
      if(!changed)position=clamp(position,c.frame,end(c)-1)
      refresh()
    },
    scrub(to){
      pause()
      solo=null
      setTime(to)
      cancelAnimationFrame(scrubRAF)
      scrubRAF=requestAnimationFrame(()=>preview())
    }
  })
}

const dirty=()=>scripts.dirty()||presets.folderDirty()||encode(doc)!==savedText
const presets=createLibrary({
  previewItem:()=>solo?.preset,
  empty,assets,notice,warn:message=>notice(message,true),
  current:()=>doc,doc:()=>{scripts.applyDrafts();return doc},dirty,
  saved(data,raw){
    Object.assign(doc,{id:data.id,name:data.name,tags:data.tags,description:data.description})
    $('name').value=doc.name
    savedText=raw
    inspect()
  },
  detach(){savedText=''},
  preview(data){
    const seed=seedLock.checked?current().seed??timelineSeed:freshSeed(current().seed)
    solo={...data,source:data,...planFor(data,{},seed)}
    setTime(0)
    preview(true)
  },
  replace
})
function replace(next,force=false){
  if(!force&&dirty()&&!confirm('当前配置有未保存的改动，仍要替换吗？'))return false
  pause()
  presets.detach()
  if(solo?.preset&&seedLock.checked)timelineSeed=solo.seed
  scripts.reset()
  doc=next
  savedText=encode(next)
  selected=-1
  past.length=future.length=position=0
  refresh()
  view.fit()
  return true
}
$('blank').onclick=()=>replace(empty())
$('export').onclick=()=>{
  try{scripts.applyDrafts()}catch(e){return notice(e.message,true)}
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
  if($('presetDialog').open||$('scriptDialog').open||!view)return
  if((e.ctrlKey||e.metaKey)&&e.code==='KeyS'){
    e.preventDefault()
    e.target.blur()
    $(e.shiftKey?'saveAs':'save').click()
    return
  }
  if(e.target.matches('input,select,textarea'))return
  if(workspace?.key(e)){e.preventDefault();return}
  const keys={ArrowLeft:'prev',ArrowRight:'next',Delete:'remove',Home:'start',End:'end',KeyS:'split',Equal:'plus',Minus:'minus'}
  const action=e.ctrlKey||e.metaKey?({KeyZ:e.shiftKey?'redo':'undo',KeyY:'redo',KeyS:'save'}[e.code]):keys[e.code]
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
function setupViewport(){
  workspace=createViewport({
    camera:player.setView,
    solo:()=>!!solo,
    effects(){
      const result=[]
      const source=solo??doc
      source.clips.forEach((clip,index)=>{
        if(!solo&&clip.spawnScript&&index!==selected)return
        if(clip.type!=='effect'||clip.muted||(!solo&&!doc.tracks.effect[clip.track-1]))return
        const chosen=solo?index===0:index===selected
        if(!chosen&&(cursor()<clip.frame||cursor()>=end(clip)))return
        result.push({index,clip,selected:chosen,name:(assets.get(clip.path)?.name||clip.path)+' · '+clip.track})
      })
      return result
    },
    select(index){
      if(selected===index)return
      if(index>=0)pause()
      selected=index
      view.render()
      inspect()
      showTime()
      $('tracks').querySelector('.clip.selected')?.scrollIntoView({block:'nearest',inline:'nearest'})
    },
    preview(clip,value){
      player.transform(clip,value)
      for(const k of ['x','y','rotation','scale']){
        const input=$('param-'+k)
        if(input)input.value=(value??clip)[k]
      }
    },
    commit(clip,patch){
      if(solo||doc.clips[selected]!==clip)return
      mark()
      Object.assign(clip,patch)
      refresh()
    }
  })
}
async function init(){
  const response=await fetch(root+'catalog.json')
  if(!response.ok||!response.headers.get('content-type')?.includes('json'))
    throw Error('请从 Drive 恢复 public/resources/SkillEffects/ 文件夹后刷新页面')
  const data=await response.json()
  for(const asset of data)assets.set(asset.path,asset)
  player=await createPlayer(document.querySelector('canvas'),assets)
  bindBackdrop(player.backdrop)
  setupTracks()
  setupViewport()
  packs()
  const sample=data.find(a=>a.type==='effect' && a.name==='EE01_05_Rejuvenate')
  doc.name='Rejuvenate'
  doc.clips=(await clipsFor(sample,0,false,token)).clips
  for(const c of doc.clips)place(doc,c)
  doc.length=Math.max(doc.length,extent(doc))
  selected=0
  position=0
  savedText=encode(doc)
  refresh()
  active=sample
  credit($('source'),sample)
  const requested=new URLSearchParams(location.search).get('presetId')
  presets.reload().then(()=>{
    if(requested){
      document.querySelector('[data-kind=preset]').click()
      return presets.openById(requested)
    }
  }).catch(e=>notice(e.message,true))
}
setupLayout()
init().catch(fail)

