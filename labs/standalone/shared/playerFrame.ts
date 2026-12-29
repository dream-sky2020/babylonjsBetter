export type Size = { width: number; height: number };
export const edges = ['n','e','s','w','nw','ne','se','sw'] as const;
export const ratios = ['16:9','16:10','4:3','21:9','9:16'];
export const frameHint = '拖动边框调整 · Shift 锁定比例 · Alt 中心缩放 · 双击恢复 · Esc 退出';

export function label({width,height}: Size) {
  const ratio = ratios.find(key => {
    const [w,h] = key.split(':').map(Number);
    return Math.abs(width*h-height*w) <= Math.max(w,h)/2;
  });
  return width+' × '+height+' · '+(ratio ?? (width/height).toFixed(2)+':1');
}

function constrained(width: number, ratio: number): Size {
  width = Math.max(320, 180*ratio, width);
  return {width: Math.round(width), height: Math.round(width/ratio)};
}

export function presetSize(size: Size, key: string) {
  const [w,h] = key.split(':').map(Number);
  return constrained(size.width, w/h);
}

// Offsets move only the editor camera. The document origin and all nodes stay intact.
export function resizeFrame(start: Size, edge: string, dx: number, dy: number, center: boolean, lock: boolean) {
  const sx = +edge.includes('e') - +edge.includes('w');
  const sy = +edge.includes('s') - +edge.includes('n');
  const dw = sx*dx*(center ? 2 : 1);
  const dh = sy*dy*(center ? 2 : 1);
  const ratio = start.width/start.height;
  const size = lock
    ? constrained(start.width + (Math.abs(dw) >= Math.abs(dh*ratio) ? dw : dh*ratio), ratio)
    : {width: Math.max(320,Math.round(start.width+dw)), height: Math.max(180,Math.round(start.height+dh))};
  return {size, x: center ? 0 : sx*(size.width-start.width)/2, y: center ? 0 : sy*(size.height-start.height)/2};
}
