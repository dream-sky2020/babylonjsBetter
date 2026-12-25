export const sizes = [
  '1280x720',
  '1920x1080',
  '2560x1440',
  '1920x1200',
  '2560x1080',
  '3440x1440',
  '1280x960',
  '490x677',
  '960x720',
  '1600x900',
];

export const previewSizes = [...sizes, '3840x2160','1280x1024','1080x1920'];
export type Size = {width:number; height:number};
export const dimension = (n:number) => Math.min(8192,Math.max(64,Math.round(n)));
export function ratio({width,height}:Size) {
  let a=width, b=height;
  while (b) [a,b]=[b,a%b];
  return width/a + ':' + height/a;
}
export function zoomAround(camera:{x:number;y:number;scale:number}, factor:number, x:number, y:number) {
  const scale=Math.min(4,Math.max(.1,camera.scale*factor));
  return {x:x-(x-camera.x)*scale/camera.scale,y:y-(y-camera.y)*scale/camera.scale,scale};
}

// Use the camera at pointer-down so fitting and rounding cannot move the opposite edge.
export function resizeFrame(start:Size, view:{x:number;y:number;scale:number}, edge:string, dx:number, dy:number, locked:boolean) {
  const horizontal=edge.includes('e')?1:edge.includes('w')?-1:0;
  const vertical=edge.includes('s')?1:edge.includes('n')?-1:0;
  let width=start.width+horizontal*dx/view.scale;
  let height=start.height+vertical*dy/view.scale;
  if(locked){
    const w=horizontal?start.width:0,h=vertical?start.height:0;
    const factor=(width*w+height*h)/(w*w+h*h);
    const scale=Math.min(8192/Math.max(start.width,start.height),Math.max(64/Math.min(start.width,start.height),factor));
    width=start.width*scale;
    height=start.height*scale;
  }
  width=dimension(width);
  height=dimension(height);
  return {
    width,height,
    view:{scale:view.scale,x:view.x+horizontal*(width-start.width)*view.scale/2,
      y:view.y+vertical*(height-start.height)*view.scale/2},
  };
}
