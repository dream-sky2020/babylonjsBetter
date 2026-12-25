import {inputTables,normalizeInputs} from '../../../core/inputs/definitions.js'
import {parse,stringify} from 'smol-toml'

export const MAX=60*60*60
export const end=c=>c.frame+c.duration
export const extent=doc=>Math.max(1,...doc.clips.map(end))
export const clamp=(v,min,max)=>Math.max(min,Math.min(v,max))
export function timecode(frames){
  return [Math.floor(frames/3600),Math.floor(frames/60)%60,frames%60]
    .map(n=>String(n).padStart(2,'0')).join(':')
}
// Plain values use frames. Accept seconds with a suffix, or minutes:seconds:frames.
export function readTime(value){
  const text=String(value).trim()
  if(/^\d+(f|帧)?$/i.test(text))return parseInt(text,10)
  if(/^\d+(\.\d+)?(s|秒)$/i.test(text))return Math.round(parseFloat(text)*60)
  const m=/^(\d+):([0-5]?\d):([0-5]?\d)$/.exec(text)
  if(m)return Number(m[1])*3600+Number(m[2])*60+Number(m[3])
  throw Error('请输入帧数、秒数（如 2.5s）或 分:秒:帧')
}
export function cut(c,at){
  const delta=at-c.frame
  if(delta<=0 || delta>=c.duration)throw Error('请将播放头移到片段内部')
  const right={...c,frame:at,duration:c.duration-delta,offset:(c.offset||0)+delta}
  c.duration=delta
  return right
}
export const limits={
  frame:['开始',0,MAX-1], duration:['时长',1,MAX],offset:['素材入点',0,MAX-1],
  x:['水平偏移',-1600,1600], y:['垂直偏移',-1200,1200],
  scale:['缩放 %',1,2000], speed:['速度 %',1,2000], rotation:['旋转 °',-360,360],
  volume:['音量 %',0,100],pitch:['音高 %',10,400],pan:['声像',-100,100]
}
export function makeClip(asset,frame,duration) {
  const params=asset.type==='effect'
    ? {x:asset.x??0,y:asset.y??0,scale:asset.scale??100,speed:asset.speed??100,rotation:0,mirror:false}
    : {volume:90,pitch:100,pan:0}
  return {type:asset.type,path:asset.path,frame,duration,offset:0,...params}
}
// Tracks are 1-based within each media type. Each flag stores track enablement.
export function nextGap(doc,c,track,frame){
  const others=doc.clips.filter(b=>b!==c && b.type===c.type && b.track===track)
  for(const b of others.sort((a,b)=>a.frame-b.frame)){
    if(frame+c.duration<=b.frame)break
    frame=Math.max(frame,end(b))
  }
  return frame
}
export function place(doc,c,preferred){
  const flags=doc.tracks[c.type]
  // Explicit drops stay on their lane. Automatic placements preserve the time.
  if(preferred){
    c.track=preferred
    c.frame=nextGap(doc,c,preferred,c.frame)
  }else{
    c.track=1
    while(nextGap(doc,c,c.track,c.frame)!==c.frame)c.track++
  }
  if(c.track>flags.length)flags.push(true)
}
export function retime(c,speed){
  const ratio=c.speed/speed
  const offset=Math.round(c.offset*ratio)
  const duration=Math.max(1,Math.round((c.offset+c.duration)*ratio)-offset)
  if(offset>=MAX || c.frame+duration>MAX)throw Error('调速后超出一小时，请缩短片段')
  return {offset,duration,speed}
}
export function validate(doc) {
  if(doc.id!==undefined&&!/^[a-zA-Z0-9_-]{1,80}$/.test(typeof doc.id==='string'?doc.id:''))
    throw Error('配置 ID 仅限 1–80 个英文字母、数字、下划线或横线')
  if(doc.description!==undefined&&typeof doc.description!=='string')throw Error('配置描述必须是文字')
  if(doc.tags!==undefined&&(!Array.isArray(doc.tags)||doc.tags.some(t=>typeof t!=='string'||!t.trim())))
    throw Error('标签必须是非空文字数组')
  if(doc.inputs!==undefined)doc.inputs=inputTables(normalizeInputs(doc.inputs))
  if(doc.initScript!==undefined&&typeof doc.initScript!=='string')throw Error('初始化脚本需要文本')
  if(![1,2].includes(doc.version) || doc.fps!==60 || typeof doc.name!=='string'||!doc.name.trim()||doc.name.length>64 ||
    !Number.isInteger(doc.length)||doc.length<1||doc.length>MAX||!Array.isArray(doc.clips)||doc.clips.length>128)
    throw Error('配置格式不正确，支持 60 FPS、最长 1 小时、最多 128 个片段')
  if(doc.tracks===undefined)doc.tracks={effect:[true],sound:[true]}
  for(const type of ['effect','sound']){
    const flags=doc.tracks?.[type]
    if(!Array.isArray(flags)||!flags.length||flags.length>128||flags.some(v=>typeof v!=='boolean'))
      throw Error('轨道配置无效')
  }
  for(const c of doc.clips) {
    if(!['effect','sound'].includes(c.type)||typeof c.path!=='string'||!c.path||c.path.includes('..')||
      (c.type==='effect' && typeof c.mirror!=='boolean') ||
      (c.muted!==undefined && typeof c.muted!=='boolean')) throw Error('片段类型或路径无效')
    for(const key of ['spawnScript','updateScript']){
      if(c[key]!==undefined&&(typeof c[key]!=='string'||c.type!=='effect'))throw Error('脚本仅适用于特效片段')
    }
    if(c.offset===undefined)c.offset=0
    for(const k of Object.keys(makeClip({type:c.type},0,1))) {
      if(!Object.hasOwn(limits,k)) continue
      const [label,min,max]=limits[k]
      if(!Number.isInteger(c[k])||c[k]<min||c[k]>max) throw Error(label+'超出范围')
    }
    if(c.track===undefined){
      // Legacy clips each had their own mute switch.
      const flags=doc.tracks[c.type]
      c.track=flags.findIndex((enabled,i)=>enabled===!c.muted && nextGap(doc,c,i+1,c.frame)===c.frame)+1
      if(!c.track)c.track=flags.push(!c.muted)
      delete c.muted
    }
    if(!Number.isInteger(c.track)||c.track<1||c.track>doc.tracks[c.type].length||
      nextGap(doc,c,c.track,c.frame)!==c.frame)throw Error('轨道无效或同轨片段重叠')
    if(end(c)>doc.length) throw Error('片段超过总帧数')
  }
  return doc
}
export const decode=text=>validate(parse(text))
export const encode=doc=>stringify(validate(doc))
