import { createRoot } from 'react-dom/client';
import { DungeonMapCanvas } from '../core/ui/DungeonMapCanvas';

// Synthetic data only. Exercise the real renderer without creating a 40k-cell editor document.
export async function runLargeMap() {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;inset:0;width:800px;height:600px;z-index:9999';
  document.body.append(host);
  const root = createRoot(host);
  const edges = { north: {}, south: {}, east: {}, west: {} };
  const map = { width: 200, height: 200, tiles: Array.from({ length: 40000 }, () => ({ edges })) };
  const controls = { scale() {} };
  const next = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const proto = CanvasRenderingContext2D.prototype;
  const original = proto.fillRect;
  let fills = 0;
  proto.fillRect = function (...args) { fills++; return original.apply(this, args); };
  try {
    const render = data => root.render(<DungeonMapCanvas map={data} cellSize={64} controls={controls} viewportKey="test:200x200" />);
    render(map);
    await next();
    await next();
    const canvas = host.querySelector('canvas');
    controls.navigate(1 / devicePixelRatio);
    await next();
    fills = 0;
    controls.navigate(1.01 / devicePixelRatio);
    await next();
    const local = fills;
    fills = 0;
    controls.navigate(1.02 / devicePixelRatio);
    await next();
    const cached = fills;
    fills = 0;
    const tiles = map.tiles.slice();
    tiles[100 * 200 + 100] = { edges, data: { entities: [{ id: 'box' }] } };
    render({ ...map, tiles });
    await next();
    await next();
    const edited = fills;
    fills = 0;
    await next();
    return { local, cached, edited, idle: fills, width: canvas.width, height: canvas.height, dpr: devicePixelRatio };
  } finally {
    proto.fillRect = original;
    root.unmount();
    sessionStorage.removeItem('dungeon-map-canvas-lab:camera:v1:test:200x200');
    host.remove();
  }
}
