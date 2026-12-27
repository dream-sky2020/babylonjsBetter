import {MAX,end,nextGap} from '../../../core/skill-effect/timeline.js'
export * from '../../../core/skill-effect/timeline.js'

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
