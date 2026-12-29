import {stage} from '../../../core/skill-effect/projection.js'
export * from '../../../core/skill-effect/projection.js'
const clampZoom = z => Math.max(0.05, Math.min(16, z))

export function fit(width, height, frame=stage) {
  return {width, height, zoom: clampZoom(Math.min((width-36)/frame.width, (height-36)/frame.height)),
    x:0, y:0, auto:true}
}
export function world(view, point) {
  return {x:view.x+(point.x-view.width/2)/view.zoom, y:view.y+(point.y-view.height/2)/view.zoom}
}
export function zoomAt(view, zoom, point) {
  const anchor=world(view,point)
  const next={...view, zoom:clampZoom(zoom), auto:false}
  const after=world(next,point)
  return {...next,x:view.x+anchor.x-after.x,y:view.y+anchor.y-after.y}
}
