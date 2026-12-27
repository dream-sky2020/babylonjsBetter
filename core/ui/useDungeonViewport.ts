import { useCallback, useLayoutEffect, useRef } from 'react';
import { zoomAt, type Camera } from './dungeonViewport';

type Size = { width: number; height: number };
export type View = Camera & Size;
export type Navigation = 'locate' | 'fit' | 'focus' | 'in' | 'out' | number;
export type ViewportControls = {
  refreshOverlay?: () => void;
  jump?: (x: number, y: number, scale?: number) => void;
  isolate?: (scale: number | null) => void;
  navigate: (action: Navigation) => void; scale: (value: number) => void };

export function useDungeonViewport(key: string | undefined, width: number, height: number,
  displayScale: number, controls: ViewportControls | undefined, focus: () => { x: number; y: number; readScale?: number } | undefined) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<View>({ width: 0, height: 0, x: 0, y: 0, scale: 1, fit: true });
  const paint = useRef<() => void>(() => {});
  const frame = useRef<number | undefined>(undefined);
  const pan = useRef<{ id: number; x: number; y: number } | undefined>(undefined);
  const space = useRef(false);
  const busy = useRef(false);
  const focusTarget = useRef(focus);
  useLayoutEffect(() => { focusTarget.current = focus; });
  const requestDraw = useCallback(() => {
    if (frame.current !== undefined) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = undefined;
      paint.current();
    });
  }, []);
  useLayoutEffect(() => {
    const root = host.current!;
    const v = view.current;
    const storageKey = 'dungeon-map-canvas-lab:camera:v1:' + key;
    const fitScale = () => Math.min(16, v.width / width, v.height / height);
    const fit = () => Object.assign(v, { x: width / 2, y: height / 2, scale: fitScale(), fit: true });
    const resize = () => {
      v.width = root.clientWidth;
      v.height = root.clientHeight;
      if (!v.width || !v.height) return;
      if (key === undefined) Object.assign(v, { x: width / 2, y: height / 2, scale: displayScale });
      else if (v.fit) fit();
      requestDraw();
    };
    v.fit = true;
    resize();
    if (key !== undefined) {
      try {
        const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');
        if (saved && !saved.fit && [saved.x, saved.y, saved.scale].every(Number.isFinite)
          && saved.scale > 0 && saved.scale <= 16) {
          Object.assign(v, { x: saved.x, y: saved.y, scale: saved.scale, fit: false });
        }
      } catch { /* Storage may be disabled. */ }
    }
    let original: Camera | undefined;
    const save = () => {
      if (key === undefined) return;
      const { x, y, scale, fit } = original ?? v;
      try { sessionStorage.setItem(storageKey, JSON.stringify({ x, y, scale, fit })); } catch { /* optional */ }
    };
    const observer = new ResizeObserver(resize);
    observer.observe(root);
    const zoom = (value: number, dx = 0, dy = 0) => {
      const scale = Math.min(16, Math.max(Math.min(0.05, fitScale()), value));
      if (scale > 0) Object.assign(v, zoomAt(v, dx, dy, scale));
    };
    const navigate = (action: Navigation) => {
      if (busy.current || pan.current) return;
      if (action === 'fit') fit();
      else if (action === 'focus' || action === 'locate') {
        const point = focusTarget.current();
        if (point) {
          v.x = point.x; v.y = point.y; v.fit = false;
          if (action === 'locate') zoom(Math.max(v.scale, point.readScale ?? 1));
        }
      } else zoom(action === 'in' ? v.scale * 1.25 : action === 'out' ? v.scale / 1.25 : action);
      requestDraw();
    };
    if (controls) {
      controls.navigate = navigate;
      controls.jump = (x, y, scale) => {
        if (busy.current || pan.current) return;
        Object.assign(v, { x, y, fit: false });
        if (scale) zoom(scale);
        requestDraw();
      };
      controls.isolate = scale => {
        if (scale === null) {
          if (original) Object.assign(v, original);
          original = undefined;
          if (v.fit) fit();
        } else {
          original ??= { x:v.x, y:v.y, scale:v.scale, fit:v.fit };
          const point = focusTarget.current();
          if (point) Object.assign(v, point, { fit: false });
          zoom(scale);
        }
        requestDraw();
      };
    }
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      if (busy.current || pan.current) return;
      const rect = root.getBoundingClientRect();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? v.height : 1);
      zoom(v.scale * Math.exp(-Math.max(-300, Math.min(300, delta)) * 0.002),
        event.clientX - rect.left - v.width / 2, event.clientY - rect.top - v.height / 2);
      requestDraw();
    };
    const down = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing ||
        (event.target instanceof Element && event.target.closest('input,select,textarea,[contenteditable=true],[role=dialog]'))) return;
      if (event.key === 'Escape' && (busy.current || pan.current)) {
        root.dispatchEvent(new Event('cancel-dungeon-drag'));
      } else if (event.code === 'Space') {
        if (event.target instanceof HTMLButtonElement && !root.matches(':hover')) return;
        space.current = true;
        if (!pan.current) root.style.cursor = 'grab';
      } else if (event.key.toLowerCase() === 'f') navigate(event.shiftKey ? 'fit' : 'focus');
      else if (event.key === '1') navigate(1);
      else return;
      event.preventDefault();
    };
    const release = () => {
      space.current = false;
      if (!pan.current) root.style.cursor = '';
    };
    const up = (event: KeyboardEvent) => { if (event.code === 'Space') release(); };
    const blur = () => { pan.current = undefined; busy.current = false; release(); };
    if (key !== undefined) {
      root.addEventListener('wheel', wheel, { passive: false });
      window.addEventListener('keydown', down);
      window.addEventListener('keyup', up);
      window.addEventListener('blur', blur);
      window.addEventListener('pagehide', save);
    }
    return () => {
      save();
      if (controls) {
        controls.jump = undefined;
        controls.isolate = undefined;
      }
      blur();
      observer.disconnect();
      root.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      window.removeEventListener('pagehide', save);
      if (frame.current !== undefined) cancelAnimationFrame(frame.current);
      frame.current = undefined;
    };
  }, [key, width, height, displayScale, controls, requestDraw]);

  return { host, view, paint, requestDraw, pan, space, busy };
}

export function prepareCanvas(canvas: HTMLCanvasElement, v: View) {
  const ratio = Math.max(1, devicePixelRatio || 1);
  const w = Math.ceil(v.width * ratio), h = Math.ceil(v.height * ratio);
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.resetTransform();
  ctx.clearRect(0, 0, w, h);
  ctx.translate(w / 2, h / 2);
  ctx.scale(ratio * v.scale, ratio * v.scale);
  ctx.translate(-v.x, -v.y);
  return ctx;
}
