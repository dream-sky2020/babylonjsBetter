import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { UiReactComponentProps } from '../../../ui-document/uiDocument.types';
import { resolveUiTextureScale } from '../../../ui-document/uiDocument.presentation';
import type { UiPrefabMetadata } from '../metadata';
import {
  defaultPixelPanelFrame, getPixelPanelFrame, getPixelPanelFrameUrl,
  getPixelPanelSampling, normalizePixelPanelScale, pixelPanelFrames, pixelPanelSamplingOptions,
} from './pixelPanelFrames';
import { drawFilteredPixelFrame } from './pixelPanelWebGL';
import { drawNearestPixelFrame, pixelPanelScale } from './pixelPanelGrid';

function SampledFrame({ url, slice, scale, sampling, fallback }: {
  url: string; slice: number; scale: number; sampling: ReturnType<typeof getPixelPanelSampling>; fallback: ReactNode;
}) {
  const { factor, value } = sampling;
  const sharpen = sampling.sharpen === true;
  const canvas = useRef<HTMLCanvasElement>(null);
  const lastDraw = useRef('');
  const [image, setImage] = useState<HTMLImageElement>();
  const [ready, setReady] = useState(false);
  const [filtered, setFiltered] = useState(false);

  useEffect(() => {
    const loaded = new Image();
    loaded.onload = () => setImage(loaded);
    loaded.src = url;
    return () => { loaded.onload = null; };
  }, [url]);

  const draw = useCallback(() => {
    const output = canvas.current;
    if (!output || !image) return;
    const { width, height } = output.getBoundingClientRect();
    const key = `${width}:${height}:${output.clientWidth}:${output.clientHeight}:${window.devicePixelRatio}:${scale}`;
    if (key === lastDraw.current) return;
    const sampled = factor > 0 && drawFilteredPixelFrame(output, image, slice, scale, factor, sharpen);
    const drawn = sampled || drawNearestPixelFrame(output, image, slice, scale);
    if (drawn) lastDraw.current = key;
    setFiltered(sampled);
    setReady(drawn);
  }, [image, slice, scale, factor, sharpen]);

  // Editor zoom changes an ancestor transform without resizing the canvas element.
  useLayoutEffect(() => { draw(); });
  useEffect(() => {
    const output = canvas.current;
    if (!output) return;
    const observer = new ResizeObserver(draw);
    observer.observe(output);
    window.addEventListener('resize', draw);
    return () => { observer.disconnect(); window.removeEventListener('resize', draw); };
  }, [draw]);

  return <>
    {ready ? null : fallback}
    <canvas data-ui-part="surface" ref={canvas} data-pixel-panel-sampling={ready ? (filtered ? value : 'nearest') : undefined}
      data-trilinear-factor={filtered && !sharpen ? factor : undefined} style={{
      position: 'absolute', inset: 0, width: '100%', height: '100%', visibility: ready ? 'visible' : 'hidden',
    }} />
  </>;
}

export default function BottomPixelPanel({ node, runtime }: UiReactComponentProps) {
  const frame = getPixelPanelFrame(node.props.frame);
  const pixelScale = resolveUiTextureScale(normalizePixelPanelScale(node.props.pixelScale), runtime.pixelRatio);
  const sampling = getPixelPanelSampling(node.props.sampling);
  const url = getPixelPanelFrameUrl(frame);
  const fallback = <div data-ui-part="fallback" style={{
    position: 'absolute', inset: 0, imageRendering: 'pixelated',
    border: '1px solid transparent',
    borderImageSource: `url("${url}")`,
    borderImageSlice: frame.slice,
    borderImageWidth: `${frame.slice * pixelScale}px`,
    borderImageRepeat: 'repeat',
  }} />;
  return <div data-ui-part="root" aria-hidden="true" data-pixel-panel-frame={frame.id} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
    <SampledFrame key={`${frame.id}:${sampling.value}`} url={url} slice={frame.slice} scale={pixelScale}
      sampling={sampling} fallback={fallback} />
  </div>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const ui: UiPrefabMetadata = {
  type: 'bottom-pixel-panel', version: 1, label: '底部像素面板', category: '基础',
  defaultSize: { width: 960, height: 144 },
  createDefaultProps: () => ({ frame: defaultPixelPanelFrame.id, pixelScale: pixelPanelScale.defaultValue, sampling: 'nearest' }),
  normalizeProps: raw => {
    const props = raw as Record<string, unknown> | null;
    return { frame: getPixelPanelFrame(props?.frame).id, pixelScale: normalizePixelPanelScale(props?.pixelScale),
      sampling: getPixelPanelSampling(props?.sampling).value };
  },
  fields: [
    { path: 'frame', label: '边框样式', control: 'select', group: '外观',
      options: pixelPanelFrames.map(({ id, label }) => ({ value: id, label })) },
    { path: 'pixelScale', label: '像素倍率', control: 'number', group: '外观',
      min: pixelPanelScale.min, max: pixelPanelScale.max, step: pixelPanelScale.step },
    { path: 'sampling', label: '贴图采样', control: 'select', group: '外观', options: pixelPanelSamplingOptions },
  ],
};
