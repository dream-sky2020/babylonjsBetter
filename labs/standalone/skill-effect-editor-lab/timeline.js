import {parse,stringify} from 'smol-toml'

export const limits={
  frame:['开始帧',0,3599], duration:['持续帧数',1,3600],
  x:['水平偏移',-1600,1600], y:['垂直偏移',-1200,1200],
  scale:['缩放 %',1,2000], speed:['速度 %',1,500], rotation:['旋转 °',-360,360],
  volume:['音量 %',0,100],pitch:['音高 %',10,400],pan:['声像',-100,100]
}
export function makeClip(asset,frame,duration) {
  const params=asset.type==='effect'
    ? {x:asset.x??0,y:asset.y??0,scale:asset.scale??100,speed:asset.speed??100,rotation:0,mirror:false}
    : {volume:90,pitch:100,pan:0}
  return {type:asset.type,path:asset.path,frame,duration,...params}
}
export function validate(doc) {
  if(doc.version!==1 || doc.fps!==60 || typeof doc.name!=='string'||!doc.name.trim()||doc.name.length>64 ||
    !Number.isInteger(doc.length)||doc.length<1||doc.length>3600||!Array.isArray(doc.clips)||doc.clips.length>128)
    throw Error('配置格式不正确，支持 60 FPS、1–3600 帧、最多 128 个片段')
  for(const c of doc.clips) {
    if(!['effect','sound'].includes(c.type)||typeof c.path!=='string'||!c.path||c.path.includes('..')||
      (c.type==='effect' && typeof c.mirror!=='boolean')) throw Error('片段类型或路径无效')
    for(const k of Object.keys(makeClip({type:c.type},0,1))) {
      if(!Object.hasOwn(limits,k)) continue
      const [label,min,max]=limits[k]
      if(!Number.isInteger(c[k])||c[k]<min||c[k]>max) throw Error(label+'超出范围')
    }
    if(c.frame+c.duration>doc.length) throw Error('片段超过总帧数')
  }
  return doc
}
export const decode=text=>validate(parse(text))
export const encode=doc=>stringify(validate(doc))
