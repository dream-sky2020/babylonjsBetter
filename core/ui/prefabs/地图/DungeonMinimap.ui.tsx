import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  DUNGEON_MINIMAP_ATLAS_EXTENTS, DUNGEON_MINIMAP_ATLAS_PATH, DUNGEON_MINIMAP_SCALE_PERCENT, DUNGEON_MINIMAP_TILE_SIZE, type DungeonMinimapModel,
} from '../../../dungeon-minimap/dungeonMinimap';
import { isDungeonMinimapOffset, resolveDungeonMinimapOffset } from '../../../dungeon-minimap/dungeonMinimapPlacement';
import { drawDungeonMinimapTiles } from '../../../dungeon-minimap/drawDungeonMinimapTiles';
import { resolveAppAssetUrl } from '../../../resources/appAssetUrl';
import type { UiReactComponentProps } from '../../../ui-document/uiDocument.types';
import { snapUiPixel } from '../../../ui-document/uiDocument.presentation';
import type { UiPrefabMetadata } from '../metadata';

const appearance = { fill: '#11171c', stroke: '#5b6a70' };
const scalePercent = DUNGEON_MINIMAP_SCALE_PERCENT;

function readModel(raw: unknown): DungeonMinimapModel | null {
  if (typeof raw !== 'string') return null;
  try {
    const value = JSON.parse(raw) as Partial<DungeonMinimapModel> | null;
    if (!value || typeof value.width !== 'number' || typeof value.height !== 'number') return null;
    const { width, height, blockedTiles } = value;
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1
      || !Number.isSafeInteger(width * height) || !Array.isArray(blockedTiles)
      || !blockedTiles.every(index => Number.isSafeInteger(index) && index >= 0 && index < width * height)) return null;
    return { width, height, blockedTiles };
  } catch {
    return null;
  }
}

export default function DungeonMinimap({ node, runtime }: UiReactComponentProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [atlas, setAtlas] = useState<HTMLImageElement | 'error' | null>(null);
  const bound = (key: 'model' | 'scalePercent' | 'imageOnly' | 'centered' | 'offsetX' | 'offsetY') => {
    const binding = node.bindings?.[key];
    return runtime.resolveBinding(binding?.source ?? `minimap.${key}`, binding?.fallback ?? node.props[key]);
  };
  const raw = bound('model');
  const model = useMemo(() => readModel(raw), [raw]);
  const rawScale = bound('scalePercent');
  const scale = typeof rawScale === 'number' && Number.isFinite(rawScale)
    ? Math.min(scalePercent.max, Math.max(scalePercent.min, rawScale)) / scalePercent.normal : 1;
  const imageOnlyValue = bound('imageOnly');
  const imageOnly = imageOnlyValue === true || imageOnlyValue === 1;
  const pixelAligned = runtime.pixelRatio !== undefined;
  const pixelRatio = runtime.pixelRatio ?? 1;
  const pixelWidth = Math.max(1, Math.round(node.layout.width * scale * pixelRatio));
  const pixelHeight = Math.max(1, Math.round(node.layout.height * scale * pixelRatio));
  const width = pixelWidth / pixelRatio;
  const height = pixelHeight / pixelRatio;
  const centered = bound('centered');
  const offsetX = bound('offsetX'), offsetY = bound('offsetY');
  const position = resolveDungeonMinimapOffset(node.layout, { width, height }, runtime.canvasSize, {
    centered: centered === true || centered === 1,
    offsetX: isDungeonMinimapOffset(offsetX) ? offsetX : 0,
    offsetY: isDungeonMinimapOffset(offsetY) ? offsetY : 0,
  });
  useEffect(() => {
    const image = new Image();
    image.onload = () => {
      const { width, height } = DUNGEON_MINIMAP_ATLAS_EXTENTS;
      setAtlas(image.naturalWidth >= width && image.naturalHeight >= height ? image : 'error');
    };
    image.onerror = () => setAtlas('error');
    image.src = resolveAppAssetUrl(DUNGEON_MINIMAP_ATLAS_PATH);
    return () => { image.onload = null; image.onerror = null; };
  }, []);

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, pixelWidth, pixelHeight);
    if (!model || !atlas || atlas === 'error') return;
    const padding = 16 * pixelRatio;
    const fitted = Math.min(Math.max(1, pixelWidth - padding) / model.width, Math.max(1, pixelHeight - padding) / model.height);
    const unit = pixelAligned && fitted >= DUNGEON_MINIMAP_TILE_SIZE ? DUNGEON_MINIMAP_TILE_SIZE : 1;
    const size = fitted >= 1 ? Math.floor(fitted / unit) * unit : fitted;
    const left = Math.round((pixelWidth - model.width * size) / 2);
    const top = Math.round((pixelHeight - model.height * size) / 2);
    drawDungeonMinimapTiles(ctx, atlas, model, size, left, top);
  }, [atlas, pixelWidth, pixelHeight, pixelRatio, pixelAligned, model]);

  const panelStyle: CSSProperties = { position: 'absolute', width, height,
    left: pixelAligned ? snapUiPixel(position.left, pixelRatio) : position.left,
    top: pixelAligned ? snapUiPixel(position.top, pixelRatio) : position.top,
    background: imageOnly ? 'transparent' : String(node.props.fill),
    boxShadow: imageOnly ? 'none' : `inset 0 0 0 1px ${node.props.stroke}` };
  if (atlas === 'error') return <div data-ui-part="root" role="status" style={{ ...panelStyle, display: 'grid', placeContent: 'center' }}>
    图集加载失败<br data-ui-part="line-break" />{DUNGEON_MINIMAP_ATLAS_PATH}
  </div>;
  return <canvas data-ui-part="root" ref={canvas} width={pixelWidth} height={pixelHeight} data-dungeon-minimap=""
    aria-label={model ? `地牢小地图，${model.blockedTiles.length} 个阻碍格` : '地牢小地图'}
    style={{ ...panelStyle, display: 'block', imageRendering: 'pixelated' }} />;
}

// eslint-disable-next-line react-refresh/only-export-components
export const ui: UiPrefabMetadata = {
  type: 'dungeon-minimap', version: 1, label: '地牢小地图', category: '地图',
  defaultSize: { width: 384, height: 384 },
  createDefaultProps: () => ({ ...appearance, model: '', scalePercent: scalePercent.normal, imageOnly: false,
    centered: false, offsetX: 0, offsetY: 0 }),
  normalizeProps: raw => {
    const props = (raw ?? {}) as Record<string, unknown>;
    return { ...Object.fromEntries(Object.entries(appearance).map(([key, fallback]) => [
      key, typeof props[key] === 'string' && /^#[0-9a-f]{6}$/i.test(props[key]) ? props[key] : fallback,
    ])), model: typeof props.model === 'string' ? props.model : '',
    scalePercent: typeof props.scalePercent === 'number' ? props.scalePercent : scalePercent.normal,
    imageOnly: props.imageOnly === true, centered: props.centered === true,
    offsetX: isDungeonMinimapOffset(props.offsetX) ? props.offsetX : 0,
    offsetY: isDungeonMinimapOffset(props.offsetY) ? props.offsetY : 0 };
  },
  fields: [
    { path: 'imageOnly', label: '仅显示图像', control: 'checkbox' },
    { path: 'fill', label: '背景颜色', control: 'color' },
    { path: 'stroke', label: '外框颜色', control: 'color' },
  ],
  bindableFields: [
    { key: 'model', label: '小地图数据（JSON）', propertyPath: 'model', valueType: 'string' },
    { key: 'scalePercent', label: '显示比例（%）', propertyPath: 'scalePercent', valueType: 'number' },
    { key: 'imageOnly', label: '仅显示图像（0 / 1）', propertyPath: 'imageOnly', valueType: 'number' },
    { key: 'centered', label: '居中显示（0 / 1）', propertyPath: 'centered', valueType: 'number' },
    { key: 'offsetX', label: '横向偏移（px）', propertyPath: 'offsetX', valueType: 'number' },
    { key: 'offsetY', label: '纵向偏移（px）', propertyPath: 'offsetY', valueType: 'number' },
  ],
};
