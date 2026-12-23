import {limits} from './timeline.js'
import {orientation} from './camera.js'

export function bounded(key,value) {
  const [,min,max]=limits[key]
  return Math.max(min,Math.min(max,Math.round(value)))
}
export function transformAt(start,part,origin,from,to,zoom,shift) {
  let dx=to.x-from.x, dy=to.y-from.y
  if(part==='rotate') {
    const angle=p=>Math.atan2(p.y-origin.y,p.x-origin.x)
    const degrees=(angle(from)-angle(to))*180/Math.PI*orientation(start)
    let r=start.rotation+(degrees+540)%360-180
    if(shift) r=Math.round(r/15)*15
    return {rotation:bounded('rotation',r>360?r-360:r< -360?r+360:r)}
  }
  if(part==='scale') {
    const radius=p=>Math.hypot(p.x-origin.x,p.y-origin.y)
    return {scale:bounded('scale',start.scale*radius(to)/Math.max(1,radius(from)))}
  }
  if(part==='x'||(part==='move'&&shift&&Math.abs(dx)>=Math.abs(dy))) dy=0
  else if(part==='y'||shift) dx=0
  return {x:bounded('x',start.x+dx/zoom),y:bounded('y',start.y+dy/zoom)}
}

export function gizmoMarkup(tool,c) {
  const handle=(part,label,title,style='')=>'<button class="handle" data-part="'+part+'" title="'+title+'" style="'+style+'">'+label+'</button>'
  const svg=content=>'<svg viewBox="-70 -70 140 140">'+content+'</svg>'
  const center=handle('move','+','自由移动 · Shift 锁轴')
  if(tool==='rotate'){
    const a=-c.rotation*orientation(c)*Math.PI/180
    const x=54*Math.cos(a),y=54*Math.sin(a)
    return svg('<circle r="54" data-part="rotate"/><path stroke="white" d="M0 0L'+x+' '+y+'"/>')+
      handle('rotate','↻','旋转 · Shift 吸附 15° · 双击归零','left:'+x+'px;top:'+y+'px')+center
  }
  if(tool==='scale')return svg('<path stroke="white" d="M0 0L48 -48"/>')+handle('scale','↗','等比缩放 · 双击恢复 100%')+center
  return svg('<path stroke="var(--x)" d="M0 0H58"/><path stroke="var(--y)" d="M0 0V58"/>')+
    handle('x','X','水平移动')+handle('y','Y','垂直移动')+center
}
