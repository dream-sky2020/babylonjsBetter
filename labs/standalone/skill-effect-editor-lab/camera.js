// Logical coordinates match the timeline: center origin, +Y down, distances in game pixels.
export const stage = { width: 816, height: 624 }
const clampZoom = z => Math.max(0.05, Math.min(16, z))

export function fit(width, height) {
  return {width, height, zoom: clampZoom(Math.min((width-36)/stage.width, (height-36)/stage.height)),
    x:0, y:0, auto:true}
}
export function screen(view, point) {
  return {x:view.width/2+(point.x-view.x)*view.zoom, y:view.height/2+(point.y-view.y)*view.zoom}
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
export function orientation(c) {
  return (c.mirror?-1:1)*(c.path.startsWith('DreamsCircle/')?-1:1)
}

// Compose the old 4096px sub-viewport into clip space, including its perspective W.
// The actual viewport now spans the entire drawing buffer, even beyond the game frame.
export function projection(view, c) {
  const p=screen(view,c)
  const x=2*p.x/view.width-1, y=1-2*p.y/view.height
  const w=-4096/stage.height
  const sx=4096*view.zoom/view.width*(c.mirror?-1:1)
  const sy=4096*view.zoom/view.height*(c.path.startsWith('DreamsCircle/')?-1:1)
  return [sx,0,0,0, 0,sy,0,0, x*w,y*w,1,w, x,y,0,1]
}
