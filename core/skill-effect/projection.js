// Logical coordinates match the timeline: center origin, +Y down, distances in game pixels.
export const stage = { width: 816, height: 624 }
export function screen(view, point) {
  return {x:view.width/2+(point.x-view.x)*view.zoom, y:view.height/2+(point.y-view.y)*view.zoom}
}
export function orientation(c) {
  return (c.mirror?-1:1)*(c.path.startsWith('DreamsCircle/')?-1:1)
}

// Compose the old 4096px sub-viewport into clip space, including its perspective W.
// The actual viewport now spans the entire drawing buffer, even beyond the game frame.
export function projection(view,c){
  return writeProjection(new Array(16),view,c,c.path)
}

// Effekseer copies all 16 entries into WASM synchronously. Overwrite even
// the zeros so a rotated view cannot contaminate the next unrotated clip.
export function writeProjection(out,view,c,path){
  const angle=(view.rotation??0)*Math.PI/180
  const cos=Math.cos(angle),sin=Math.sin(angle),mirror=view.mirror?-1:1
  const plain=!angle && mirror===1
  const px=plain?c.x:cos*mirror*c.x-sin*c.y
  const py=plain?c.y:sin*mirror*c.x+cos*c.y
  const cx=view.width/2+(px-view.x)*view.zoom
  const cy=view.height/2+(py-view.y)*view.zoom
  const x=2*cx/view.width-1
  const y=1-2*cy/view.height
  const w=-4096/stage.height
  const sx=4096*view.zoom/view.width*(c.mirror?-1:1)
  const sy=4096*view.zoom/view.height*(path.startsWith('DreamsCircle/')?-1:1)
  out[0]=plain?sx:sx*cos*mirror
  out[1]=plain?0:-sx*sin*mirror*view.width/view.height
  out[2]=out[3]=0
  out[4]=plain?0:sy*sin*view.height/view.width
  out[5]=plain?sy:sy*cos
  out[6]=out[7]=0
  out[8]=x*w
  out[9]=y*w
  out[10]=1
  out[11]=w
  out[12]=x
  out[13]=y
  out[14]=0
  out[15]=1
  return out
}
