import { viewportLookup, viewportGrid } from '../map-document/dungeonMapDocument.projection.ts';
import { ChunkCache, gridRange, spatialIndex, type Rect, type Grid } from './dungeonViewport';
import { prepareCanvas, useDungeonViewport, type ViewportControls, type View } from './useDungeonViewport';
import React, { useLayoutEffect, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IEntityContainer } from '@/core/entity';
import type {
  DungeonMapData,
  DungeonMapDocumentV2,
  DungeonMapDirection,
  DungeonMapTileContainer,
} from '@/core/map';
import {
  DungeonMapSvgTintCache,
  resolveDungeonMapEntityAppearance,
  type DungeonMapEntityTypeColors,
} from './dungeon-map-svg-tint';
import {
  createDungeonMapCanvasView,
  createLegacyDungeonMapCanvasView,
} from './dungeon-map-canvas-view';
import {
  layoutDungeonMapEntityStack,
  type DungeonMapEntityRegion,
} from './dungeon-map-entity-stack';
import {
  dungeonMapGridPointPosition as gridPointPosition,
  dungeonMapSpaceMetrics,
  dungeonMapTopologyColors as topologyColors,
  northTileSidePolygon,
} from './dungeon-map-space-geometry';

export type DungeonMapPatterns = {
  wall?: string;
  floor?: string;
  player?: string;
  event?: string;
  edgeNorth?: string;
  edgeEast?: string;
  edgeSouth?: string;
  edgeWest?: string;
  sharedEdge?: string;
  sharedPoint?: string;
};

export type DungeonMapSelection = {
  mode: 'map' | 'tile' | 'edge' | 'shared' | 'point';
  x: number;
  y: number;
  direction?: DungeonMapDirection;
  sharedEdgeId?: string;
  sharedPointId?: string;
};

export type DungeonMapSelectionMode = DungeonMapSelection['mode'] | 'all';
export type DungeonMapPatternRendering = 'canvas' | 'svg';
export type DungeonMapEntityViewMode = 'overview' | 'entities';

export type DungeonMapEntityMove = {
  entityId: string;
  from: DungeonMapSelection;
  to: DungeonMapSelection;
  copy: boolean;
};

type DungeonMapDragBox = {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  operation: 'select' | 'deselect';
};

const selectionIdentity = (selection: DungeonMapSelection): string => {
  if (selection.mode === 'shared' && selection.sharedEdgeId) return `shared:${selection.sharedEdgeId}`;
  if (selection.mode === 'point' && selection.sharedPointId) return `point:${selection.sharedPointId}`;
  return `${selection.mode}:${selection.x}:${selection.y}:${selection.direction ?? ''}`;
};

type DungeonMapCanvasDataSource =
  | {
      /** V1 兼容输入。 */
      map: DungeonMapData;
      document?: never;
    }
  | {
      map?: never;
      /** V2 文档直接通过 Grid 与 ECS 索引生成最小绘制视图。 */
      document: DungeonMapDocumentV2;
    };

export type DungeonMapCanvasProps = DungeonMapCanvasDataSource & {
  cellSize?: number;
  displayScale?: number;
  viewportKey?: string;
  controls?: ViewportControls;
  spaceOpacity?: Partial<Record<DungeonMapSelection['mode'], number>>;
  filterContainer?: (data: IEntityContainer) => IEntityContainer | undefined;
  onPaint?: (phase: 'start' | 'move' | 'end' | 'cancel' | 'hover', cell?: { x:number; y:number }) => void;
  canPick?: (item: DungeonMapSelection) => boolean;
  paintDetails?: (ctx: CanvasRenderingContext2D, view: View, grid: Grid) => void;
  onIsolate?: (item: DungeonMapSelection) => void;
  outerPadding?: number;
  minCanvasWidth?: number;
  minCanvasHeight?: number;
  showGrid?: boolean;
  showCoordinates?: boolean;
  patterns?: DungeonMapPatterns;
  /** `canvas` 使用程序化几何；`svg` 使用并按 Entity 数据染色素材。 */
  patternRendering?: DungeonMapPatternRendering;
  /** `overview` 使用空间容器的聚合外观；`entities` 展开每个 Entity 实例。 */
  entityViewMode?: DungeonMapEntityViewMode;
  /** Entity Type Registry 提供的 Lab 主色；存在时启用数据着色。 */
  entityTypeColors?: DungeonMapEntityTypeColors;
  edgeThicknessRatio?: number;
  sharedEdgeThicknessRatio?: number;
  selectionMode?: DungeonMapSelectionMode;
  selection?: DungeonMapSelection;
  /** 受控选择集合；空数组表示当前没有选中任何数据容器。 */
  selections?: DungeonMapSelection[];
  onSelectionChange?: (selection: DungeonMapSelection) => void;
  onSelectionsChange?: (selections: DungeonMapSelection[]) => void;
  selectedEntityId?: string;
  onEntitySelect?: (entityId: string, location: DungeonMapSelection) => void;
  onEntityMove?: (move: DungeonMapEntityMove) => void;
  onTileClick?: (x: number, y: number, tile: DungeonMapTileContainer | undefined) => void;
  className?: string;
  style?: React.CSSProperties;
  keyboardEnabled?: boolean;
};

const directions: DungeonMapDirection[] = ['north', 'east', 'south', 'west'];
const directionAngle: Record<DungeonMapDirection, number> = {
  north: -Math.PI / 2,
  east: 0,
  south: Math.PI / 2,
  west: Math.PI,
};
const directionVector: Record<DungeonMapDirection, { x: number; y: number }> = {
  north: { x: 0, y: -1 },
  east: { x: 1, y: 0 },
  south: { x: 0, y: 1 },
  west: { x: -1, y: 0 },
};

const patternKey = {
  north: 'edgeNorth',
  east: 'edgeEast',
  south: 'edgeSouth',
  west: 'edgeWest',
} as const;

const hasData = (value: unknown) =>
  value != null &&
  (!Array.isArray(value) || value.length > 0) &&
  (typeof value !== 'object' || Array.isArray(value) || (
    Array.isArray((value as { entities?: unknown }).entities)
      ? (value as { entities: unknown[] }).entities.length > 0
      : Object.keys(value).length > 0
  ));

const loadImage = (source: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = source;
  });

const distanceToSegment = (
  pointX: number,
  pointY: number,
  startX: number,
  startY: number,
  endX: number,
  endY: number,
) => {
  const segmentX = endX - startX;
  const segmentY = endY - startY;
  const lengthSquared = segmentX * segmentX + segmentY * segmentY;
  if (lengthSquared === 0) return Math.hypot(pointX - startX, pointY - startY);
  const projection = Math.max(0, Math.min(1,
    ((pointX - startX) * segmentX + (pointY - startY) * segmentY) / lengthSquared,
  ));
  return Math.hypot(
    pointX - (startX + segmentX * projection),
    pointY - (startY + segmentY * projection),
  );
};

const drawThreeSlice = (
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  width: number,
  height: number,
  cap: number,
) => {
  const sourceWidth = image.naturalWidth;
  const sourceHeight = image.naturalHeight;
  const sourceCap = Math.min(sourceHeight / 2, sourceWidth / 2);
  const targetCap = Math.min(cap, width / 2);
  context.drawImage(image, 0, 0, sourceCap, sourceHeight, x, y, targetCap, height);
  context.drawImage(
    image,
    sourceCap,
    0,
    sourceWidth - sourceCap * 2,
    sourceHeight,
    x + targetCap,
    y,
    width - targetCap * 2,
    height,
  );
  context.drawImage(
    image,
    sourceWidth - sourceCap,
    0,
    sourceCap,
    sourceHeight,
    x + width - targetCap,
    y,
    targetCap,
    height,
  );
};

/**
 * 描出位于单格北侧的梯形边。调用方只需先按方向旋转画布。
 * 四个方向复用同一组尺寸，因此相邻梯形会共享完全一致的角点。
 */
const traceTileEdgeTrapezoid = (
  context: CanvasRenderingContext2D,
  cell: number,
  edgeThickness: number,
) => {
  const [outerLeft, outerRight, innerRight, innerLeft] = northTileSidePolygon(cell, edgeThickness);
  context.beginPath();
  context.moveTo(outerLeft.x, outerLeft.y);
  context.lineTo(outerRight.x, outerRight.y);
  context.lineTo(innerRight.x, innerRight.y);
  context.lineTo(innerLeft.x, innerLeft.y);
  context.closePath();
};

const drawSelection = (
  context: CanvasRenderingContext2D,
  selection: DungeonMapSelection,
  cell: number,
  gap: number,
  pitch: number,
  edgeThickness: number,
  sharedThickness: number,
  pointSize: number,
  originX: number,
  originY: number,
  mapWidth: number,
  mapHeight: number,
) => {
  const left = originX + selection.x * pitch;
  const top = originY + selection.y * pitch;
  context.save();
  context.fillStyle = 'rgba(255, 209, 102, .34)';
  context.strokeStyle = '#ffd166';
  context.lineWidth = 2 / Math.max(0.5, context.getTransform().a / Math.max(1, devicePixelRatio));
  context.lineJoin = 'miter';

  if (selection.mode === 'map') {
    const mapPixelWidth = mapWidth * cell + Math.max(0, mapWidth - 1) * gap;
    const mapPixelHeight = mapHeight * cell + Math.max(0, mapHeight - 1) * gap;
    context.fillRect(originX, originY, mapPixelWidth, mapPixelHeight);
    context.strokeRect(originX + 1, originY + 1, mapPixelWidth - 2, mapPixelHeight - 2);
    context.restore();
    return;
  }

  if (selection.mode === 'tile') {
    const tileBodySize = Math.max(0, cell - edgeThickness * 2);
    context.fillRect(left + edgeThickness, top + edgeThickness, tileBodySize, tileBodySize);
    context.strokeRect(
      left + edgeThickness + 1,
      top + edgeThickness + 1,
      Math.max(0, tileBodySize - 2),
      Math.max(0, tileBodySize - 2),
    );
    context.restore();
    return;
  }

  if (selection.mode === 'point') {
    const centerX = originX + gridPointPosition(selection.x, mapWidth, cell, gap, pitch);
    const centerY = originY + gridPointPosition(selection.y, mapHeight, cell, gap, pitch);
    context.fillRect(centerX - pointSize / 2, centerY - pointSize / 2, pointSize, pointSize);
    context.strokeRect(centerX - pointSize / 2, centerY - pointSize / 2, pointSize, pointSize);
    context.restore();
    return;
  }

  context.translate(left + cell / 2, top + cell / 2);
  context.rotate(directionAngle[selection.direction ?? 'north'] + Math.PI / 2);

  if (selection.mode === 'edge') {
    traceTileEdgeTrapezoid(context, cell, edgeThickness);
    context.fill();
    context.stroke();
  } else {
    // Shared edges stay a central strip so they cannot be confused with tile-edge trapezoids.
    const length = cell;
    const centerY = -cell / 2 - gap / 2;
    const top = centerY - sharedThickness / 2;
    context.fillRect(-length / 2, top, length, sharedThickness);
    context.strokeRect(-length / 2, top, length, sharedThickness);
  }

  context.restore();
};

const DungeonMapCanvasComponent: React.FC<DungeonMapCanvasProps> = ({
  map: legacyMap,
  document,
  cellSize = 42,
  displayScale = 1,
  viewportKey,
  controls, spaceOpacity, filterContainer, canPick, paintDetails, onIsolate, onPaint,
  outerPadding = 0,
  minCanvasWidth = 0,
  minCanvasHeight = 0,
  showGrid = true,
  showCoordinates = false,
  patterns,
  patternRendering = 'canvas',
  entityViewMode = 'overview',
  entityTypeColors,
  edgeThicknessRatio = 0.12,
  sharedEdgeThicknessRatio = 0.24,
  selectionMode = 'tile',
  selection,
  selections,
  onSelectionChange,
  onSelectionsChange,
  selectedEntityId,
  onEntitySelect,
  onEntityMove,
  onTileClick,
  className,
  style,
}) => {
  const map = useMemo(() => {
    if (document) return createDungeonMapCanvasView(document);
    if (legacyMap) return createLegacyDungeonMapCanvasView(legacyMap);
    throw new Error('DungeonMapCanvas 必须提供 map 或 document。');
  }, [document, legacyMap]);
  const mapCanvasRef = useRef<HTMLCanvasElement>(null);
  const selectionCanvasRef = useRef<HTMLCanvasElement>(null);
  const dragOverlayRef = useRef<HTMLDivElement>(null);
  const entityDragOverlayRef = useRef<HTMLDivElement>(null);
  const entityRegionsRef = useRef<DungeonMapEntityRegion[]>([]);
  const entityDragRef = useRef<{
    entityId: string;
    source: DungeonMapSelection;
    startX: number;
    startY: number;
    endX: number;
    endY: number;
    copy: boolean;
    target?: DungeonMapSelection;
  } | undefined>(undefined);
  const stroke = useRef<number | undefined>(undefined);
  const suppressClickRef = useRef(false);
  const imagesRef = useRef<Record<string, HTMLImageElement>>({});
  const dragBoxRef = useRef<DungeonMapDragBox | undefined>(undefined);
  const dragFrameRef = useRef<number | undefined>(undefined);
  const [entityDragTarget, setEntityDragTarget] = useState<DungeonMapSelection>();
  const [imageRevision, setImageRevision] = useState(0);
  const [tintCache] = useState(() => new DungeonMapSvgTintCache());
  const sharedEdgeById = useMemo(() => {
    const r = viewportGrid(map)?.regular;
    return viewportLookup(map.sharedEdges, r && (id=>r.edgeIndex(id)));
  }, [map]);
  const sharedPointById = useMemo(() => {
    const r = viewportGrid(map)?.regular;
    return viewportLookup(map.sharedPoints, r && (id=>r.pointIndex(id)));
  }, [map]);
  const cell = Math.max(8, cellSize);
  const spaceMetrics = dungeonMapSpaceMetrics(cell, edgeThicknessRatio, sharedEdgeThicknessRatio);
  const { sharedThickness, edgeThickness, hasSharedLayer, gap, pointSize, pitch } = spaceMetrics;
  // The shared-edge slot must be exactly as wide as the rendered shared edge.
  // Extra gutter space exposes the dark canvas between tile and shared layers.
  const contentWidth = map.width * cell + Math.max(0, map.width - 1) * gap;
  const contentHeight = map.height * cell + Math.max(0, map.height - 1) * gap;
  // topologyMargin belongs to the map itself; canvasPadding is interaction space outside the map.
  const topologyMargin = hasSharedLayer ? gap : 0;
  const canvasPadding = Math.max(0, outerPadding);
  const naturalWidth = contentWidth + topologyMargin * 2 + canvasPadding * 2;
  const naturalHeight = contentHeight + topologyMargin * 2 + canvasPadding * 2;
  const width = Math.max(naturalWidth, Math.max(0, minCanvasWidth));
  const height = Math.max(naturalHeight, Math.max(0, minCanvasHeight));
  const originX = topologyMargin + canvasPadding + (width - naturalWidth) / 2;
  const originY = topologyMargin + canvasPadding + (height - naturalHeight) / 2;
  const grid = useMemo(() => ({ originX, originY, pitch, cols: map.width, rows: map.height }),
    [originX, originY, pitch, map.width, map.height]);
  const nearby = useMemo(() => spatialIndex(map), [map]);
  const cache = useMemo(() => new ChunkCache(), [grid, showGrid, showCoordinates, edgeThickness, cell,
    entityTypeColors, patterns, patternRendering, imageRevision, spaceOpacity, filterContainer]);
  const revision = useRef(0);
  useLayoutEffect(() => { revision.current++; }, [map]);
  const { host, view, paint, requestDraw, pan, space, busy } = useDungeonViewport(
    viewportKey, width, height, displayScale, controls, () => {
      const items = selections ?? (selection ? [selection] : []);
      if (!items.length) return;
      let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
      for (const item of items) {
        const dir = item.direction && directionVector[item.direction];
        const offset = item.mode === 'shared' ? pitch / 2 : (cell - edgeThickness) / 2;
        const axis = (i: number, origin: number, count: number, delta: number) =>
          item.mode === 'point' ? origin + gridPointPosition(i, count, cell, gap, pitch)
          : origin + i * pitch + cell / 2 + delta * offset;
        const x = item.mode === 'map' ? width / 2 : axis(item.x, originX, map.width, dir ? dir.x : 0);
        const y = item.mode === 'map' ? height / 2 : axis(item.y, originY, map.height, dir ? dir.y : 0);
        left = Math.min(left, x); right = Math.max(right, x);
        top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
      return { x: (left + right) / 2, y: (top + bottom) / 2, readScale: 128 / cell };
    });
  const updateDragOverlay = useCallback(() => {
    const overlay = dragOverlayRef.current;
    if (!overlay) return;
    const dragBox = dragBoxRef.current;
    if (!dragBox) {
      overlay.style.display = 'none';
      return;
    }
    const left = Math.min(dragBox.startX, dragBox.endX);
    const top = Math.min(dragBox.startY, dragBox.endY);
    const boxWidth = Math.abs(dragBox.endX - dragBox.startX);
    const boxHeight = Math.abs(dragBox.endY - dragBox.startY);
    const isDeselecting = dragBox.operation === 'deselect';
    overlay.style.display = 'block';
    const v = view.current;
    overlay.style.left = ((left - v.x) * v.scale + v.width / 2) + 'px';
    overlay.style.top = ((top - v.y) * v.scale + v.height / 2) + 'px';
    overlay.style.width = boxWidth * v.scale + 'px';
    overlay.style.height = boxHeight * v.scale + 'px';
    overlay.style.background = isDeselecting ? 'rgba(255, 107, 122, .12)' : 'rgba(77, 208, 225, .12)';
    overlay.style.borderColor = isDeselecting ? '#ff6b7a' : '#4dd0e1';
  }, [view]);
  const scheduleDragOverlay = useCallback(() => {
    if (dragFrameRef.current !== undefined) return;
    dragFrameRef.current = window.requestAnimationFrame(() => {
      dragFrameRef.current = undefined;
      updateDragOverlay();
    });
  }, [updateDragOverlay]);
  const clearDragBox = useCallback(() => {
    dragBoxRef.current = undefined;
    if (dragFrameRef.current !== undefined) {
      window.cancelAnimationFrame(dragFrameRef.current);
      dragFrameRef.current = undefined;
    }
    updateDragOverlay();
  }, [updateDragOverlay]);
  const getSharedEdgeVisualSides = useCallback((edge: NonNullable<DungeonMapData['sharedEdges']>[number]) => {
    const seen = new Set<string>();
    return edge.sides.filter((side) => {
      const vector = directionVector[side.direction];
      const centerX = originX + side.x * pitch + cell / 2 + vector.x * (cell / 2 + gap / 2);
      const centerY = originY + side.y * pitch + cell / 2 + vector.y * (cell / 2 + gap / 2);
      const key = `${Math.round(centerX * 1000)},${Math.round(centerY * 1000)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [cell, gap, originX, originY, pitch]);

  useEffect(() => {
    if (patternRendering !== 'svg') {
      imagesRef.current = {};
      return;
    }
    let active = true;
    imagesRef.current = {};
    Object.entries(patterns ?? {}).forEach(([key, source]) => {
      if (!source) return;
      loadImage(source).then((image) => {
        if (!active) return;
        imagesRef.current[key] = image;
        setImageRevision((value) => value + 1);
      });
    });
    return () => {
      active = false;
    };
  }, [patternRendering, patterns]);

  // Only request tints for surfaces actually painted by a visible chunk.
  const requestedTints = useMemo(() => new Set<string>(), [patterns, patternRendering, map]);
  useEffect(() => () => tintCache.clear(), [tintCache]);

  useEffect(() => {
    updateDragOverlay();
    return () => {
      if (dragFrameRef.current !== undefined) {
        window.cancelAnimationFrame(dragFrameRef.current);
        dragFrameRef.current = undefined;
      }
    };
  }, [updateDragOverlay]);

  const drawMap = useCallback(() => {
    const canvas = mapCanvasRef.current;
    const v = view.current;
    if (!canvas || !v.width || !v.height) return;
    const target = prepareCanvas(canvas, v);
    const rect = {
      left: v.x - v.width / (2 * v.scale), top: v.y - v.height / (2 * v.scale),
      right: v.x + v.width / (2 * v.scale), bottom: v.y + v.height / (2 * v.scale),
    };
    target.fillStyle = '#07100d';
    target.fillRect(0, 0, width, height);
    const resolveAppearance = (data: unknown) => entityTypeColors
      ? resolveDungeonMapEntityAppearance(data, entityTypeColors)
      : undefined;
    const resolveImage = (
      data: unknown,
      source: string | undefined,
      fallback: HTMLImageElement | undefined,
    ) => {
      if (patternRendering !== 'svg') return undefined;
      const appearance = resolveAppearance(data);
      if (!appearance || !source) return fallback;
      const tinted = tintCache.get(source, appearance.mixedColor);
      const key = source + '|' + appearance.mixedColor;
      if (!tinted && !requestedTints.has(key)) {
        requestedTints.add(key);
        void tintCache.load(source, appearance.mixedColor).then(
          () => setImageRevision(value => value + 1),
          () => { /* retain the unmodified image */ },
        );
      }
      return tinted ?? fallback;
    };
    const entityRegions: DungeonMapEntityRegion[] = [];
    const drawTile = (context: CanvasRenderingContext2D, left: number, top: number) => {
      context.save();
      context.globalAlpha = spaceOpacity?.tile ?? 1;
      context.fillStyle = topologyColors.background;
      context.fillRect(left, top, cell, cell);
      if (showGrid) {
        context.save();
        const tileBodySize = Math.max(0, cell - edgeThickness * 2);
        context.fillStyle = topologyColors.tile;
        context.fillRect(left + edgeThickness, top + edgeThickness, tileBodySize, tileBodySize);
        context.strokeStyle = topologyColors.outline;
        context.lineWidth = 0.75;
        context.strokeRect(left + edgeThickness + 0.5, top + edgeThickness + 0.5, Math.max(0, tileBodySize - 1), Math.max(0, tileBodySize - 1));
        context.globalAlpha = spaceOpacity?.edge ?? 1;
        directions.forEach((direction) => {
          context.save();
          context.translate(left + cell / 2, top + cell / 2);
          context.rotate(directionAngle[direction] + Math.PI / 2);
          traceTileEdgeTrapezoid(context, cell, edgeThickness);
          context.fillStyle = topologyColors.side;
          context.fill();
          context.stroke();
          context.restore();
        });
        context.restore();
      }
      context.restore();
    };
    // Reuse the identical tile geometry at overview scales, even on a cold cache.
    const density = v.scale * Math.max(1, devicePixelRatio);
    const level = 2 ** Math.ceil(Math.log2(density));
    let stamp: HTMLCanvasElement | undefined;
    if (entityViewMode === 'overview' && level * cell <= 32) {
      stamp = cache.get('tile', 64, 0, () => 'tile', ctx => {
        ctx.scale(64 / cell, 64 / cell);
        drawTile(ctx, 0, 0);
      });
    }
    const implicit = viewportGrid(map);
    // At overview zoom the entire regular background is a repetition of one pitch.
    // Use a single pattern fill instead of millions of drawImage and fillRect calls.
    const repeatGrid = implicit && entityViewMode==='overview' && density*pitch<=8
      ? cache.get('regular-grid',64,0,()=> 'grid',ctx=>{
          ctx.scale(64/pitch,64/pitch);
          drawTile(ctx,gap,gap);
          if (!showGrid || !hasSharedLayer) return;
          ctx.globalAlpha=spaceOpacity?.shared ?? 1;
          ctx.fillStyle=topologyColors.sharedEdge;
          ctx.fillRect(gap,0,cell,gap);
          ctx.fillRect(0,gap,gap,cell);
          ctx.globalAlpha=spaceOpacity?.point ?? 1;
          ctx.fillStyle=topologyColors.point;
          ctx.fillRect(0,0,gap,gap);
        }) : undefined;
    const render = (context: CanvasRenderingContext2D, area: Rect) => {
      const range = gridRange(area, grid);
      const { x0, x1, y0, y1 } = range;
      const { edges, points } = nearby(range,true);
      const drawContainerLayers = (
        data: IEntityContainer | undefined,
        location: DungeonMapSelection,
        bounds: { x: number; y: number; width: number; height: number },
        drawSurface: (surfaceData: IEntityContainer | undefined) => void,
      ) => {
        if (entityViewMode === 'overview' && data && (spaceOpacity || filterContainer)) {
          const opacity = spaceOpacity?.[location.mode] ?? 1;
          const visible = filterContainer ? filterContainer(data) : data;
          if (!opacity || !visible) return;
          context.save();
          context.globalAlpha = opacity;
          drawSurface(visible);
          context.restore();
          return;
        }
        const regions = entityViewMode === 'entities'
          ? layoutDungeonMapEntityStack(data, location, bounds)
          : [];
        if (regions.length === 0) {
          drawSurface(data);
          return;
        }
        for (const region of regions) {
          entityRegions.push(region);
          context.save();
          context.translate(region.x - bounds.x, region.y - bounds.y);
          if (entityDragRef.current?.entityId === region.entity.id) context.globalAlpha = 0.32;
          drawSurface({ entities: [region.entity] });
          context.restore();
        }
      };

      const pattern = repeatGrid && context.createPattern(repeatGrid,'repeat');
      if (pattern) {
        context.save();
        context.translate(originX-gap,originY-gap);
        context.scale(pitch/64,pitch/64);
        context.fillStyle=pattern;
        context.fillRect(0,0,(contentWidth+2*gap)*64/pitch,(contentHeight+2*gap)*64/pitch);
        context.restore();
      } else {
        // Pass 1: topology structure. Every target gets a stable geometric slot:
        // center square = Tile, trapezoids = Sides, rectangles = shared Edges,
        // intersection squares = Points. Entity data is painted over these slots.
        for (let y = y0; y < y1; y += 1) {
          for (let x = x0; x < x1; x += 1) {
            const left = originX + x * pitch;
            const top = originY + y * pitch;
            if (stamp) context.drawImage(stamp, left, top, cell, cell);
            else drawTile(context, left, top);
          }
        }

        if (showGrid) {
          context.save();
          context.globalAlpha = spaceOpacity?.shared ?? 1;
          if (hasSharedLayer && implicit) {
            context.fillStyle = topologyColors.sharedEdge;
            for (let y=y0; y<=y1; y++) for (let x=x0; x<=x1; x++) {
              const left=originX+x*pitch, top=originY+y*pitch;
              if (y<y1) context.fillRect(left-gap,top,gap,cell);
              if (x<x1) context.fillRect(left,top-gap,cell,gap);
            }
            context.globalAlpha = spaceOpacity?.point ?? 1;
            context.fillStyle = topologyColors.point;
            for (let y=y0; y<=y1; y++) for (let x=x0; x<=x1; x++) {
              context.fillRect(originX+x*pitch-gap/2-pointSize/2,originY+y*pitch-gap/2-pointSize/2,pointSize,pointSize);
            }
          }
          if (hasSharedLayer && !implicit) edges.forEach((edge) => {
            getSharedEdgeVisualSides(edge).forEach((side) => {
              context.save();
              context.translate(originX + side.x * pitch + cell / 2, originY + side.y * pitch + cell / 2);
              context.rotate(directionAngle[side.direction] + Math.PI / 2);
              context.fillStyle = topologyColors.sharedEdge;
              context.fillRect(-cell / 2, -cell / 2 - gap, cell, sharedThickness);
              context.restore();
            });
          });
          context.globalAlpha = spaceOpacity?.point ?? 1;
          if (hasSharedLayer && !implicit) points.forEach((point) => {
            point.positions.forEach((position) => {
              const centerX = originX + gridPointPosition(position.gridX, map.width, cell, gap, pitch);
              const centerY = originY + gridPointPosition(position.gridY, map.height, cell, gap, pitch);
              context.fillStyle = topologyColors.point;
              context.fillRect(centerX - pointSize / 2, centerY - pointSize / 2, pointSize, pointSize);
            });
          });
          context.restore();
        }

      }
      // Pass 2: Entity data. Only spatial targets with attached Entity data get
      // filled geometry, patterns, and registry colors.
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          if (implicit && !implicit.attached.tiles.has(y*map.width+x)) continue;
          const tile = map.tiles[y * map.width + x];
          if (!hasData(tile?.data)) continue;
          const left = originX + x * pitch;
          const top = originY + y * pitch;
          const tileBodySize = Math.max(0, cell - edgeThickness * 2);
          drawContainerLayers(tile.data, { mode: 'tile', x, y }, {
            x: left + edgeThickness,
            y: top + edgeThickness,
            width: tileBodySize,
            height: tileBodySize,
          }, (surfaceData) => {
            const appearance = resolveAppearance(surfaceData);
            context.fillStyle = '#294c3f';
            context.fillRect(left + edgeThickness, top + edgeThickness, tileBodySize, tileBodySize);
            if (patternRendering === 'svg' && imagesRef.current.floor) {
              context.drawImage(
                resolveImage(surfaceData, patterns?.floor, imagesRef.current.floor) ?? imagesRef.current.floor,
                left + edgeThickness,
                top + edgeThickness,
                tileBodySize,
                tileBodySize,
              );
            } else if (appearance) {
              context.save();
              context.globalAlpha *= 0.42;
              context.fillStyle = appearance.mixedColor;
              context.fillRect(left + edgeThickness, top + edgeThickness, tileBodySize, tileBodySize);
              context.restore();
            }
          });
        }
      }

      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          if (implicit && !implicit.attached.tiles.has(y*map.width+x)) continue;
          const tile = map.tiles[y * map.width + x];
          directions.forEach((direction) => {
            if (
              !tile ||
              !hasData(tile.edges[direction].data)
            ) return;
            const data = tile.edges[direction].data;
            const left = originX + x * pitch;
            const top = originY + y * pitch;
            const bounds = direction === 'north'
              ? { x: left, y: top, width: cell, height: edgeThickness }
              : direction === 'east'
                ? { x: left + cell - edgeThickness, y: top, width: edgeThickness, height: cell }
                : direction === 'south'
                  ? { x: left, y: top + cell - edgeThickness, width: cell, height: edgeThickness }
                  : { x: left, y: top, width: edgeThickness, height: cell };
            drawContainerLayers(data, { mode: 'edge', x, y, direction }, bounds, (surfaceData) => {
              const appearance = resolveAppearance(surfaceData);
              const source = patterns?.[patternKey[direction]];
              const image = resolveImage(surfaceData, source, imagesRef.current[patternKey[direction]]);
              context.save();
              context.translate(left + cell / 2, top + cell / 2);
              context.rotate(directionAngle[direction] + Math.PI / 2);
              traceTileEdgeTrapezoid(context, cell, edgeThickness);
              if (image) {
                context.clip();
                drawThreeSlice(context, image, -cell / 2, -cell / 2, cell, edgeThickness, edgeThickness);
              } else {
                context.fillStyle = appearance?.mixedColor ?? '#8fb9a8';
                context.fill();
              }
              context.restore();
            });
          });
        }
      }

      if (hasSharedLayer) edges.forEach((edge) => {
        if (!hasData(edge.edge.data)) return;
        getSharedEdgeVisualSides(edge).forEach((side) => {
          const left = originX + side.x * pitch;
          const top = originY + side.y * pitch;
          const vector = directionVector[side.direction];
          const centerX = left + cell / 2 + vector.x * (cell / 2 + gap / 2);
          const centerY = top + cell / 2 + vector.y * (cell / 2 + gap / 2);
          const horizontal = side.direction === 'north' || side.direction === 'south';
          const bounds = {
            x: centerX - (horizontal ? cell : sharedThickness) / 2,
            y: centerY - (horizontal ? sharedThickness : cell) / 2,
            width: horizontal ? cell : sharedThickness,
            height: horizontal ? sharedThickness : cell,
          };
          drawContainerLayers(edge.edge.data, {
            mode: 'shared',
            x: side.x,
            y: side.y,
            direction: side.direction,
            sharedEdgeId: edge.id,
          }, bounds, (surfaceData) => {
            const appearance = resolveAppearance(surfaceData);
            const image = resolveImage(surfaceData, patterns?.sharedEdge, imagesRef.current.sharedEdge);
            context.save();
            context.translate(left + cell / 2, top + cell / 2);
            context.rotate(directionAngle[side.direction] + Math.PI / 2);
            const stripY = -cell / 2 - gap / 2 - sharedThickness / 2;
            if (image) {
              drawThreeSlice(context, image, -cell / 2, stripY, cell, sharedThickness, sharedThickness / 2);
            } else {
              context.fillStyle = appearance?.mixedColor ?? '#7ee8bb';
              context.fillRect(-cell / 2, stripY, cell, sharedThickness);
            }
            context.restore();
          });
        });
      });

      if (hasSharedLayer) points.forEach((sharedPoint) => {
        if (!hasData(sharedPoint.point.data)) return;
        sharedPoint.positions.forEach((position) => {
          const centerX = originX + gridPointPosition(position.gridX, map.width, cell, gap, pitch);
          const centerY = originY + gridPointPosition(position.gridY, map.height, cell, gap, pitch);
          drawContainerLayers(sharedPoint.point.data, {
            mode: 'point',
            x: position.gridX,
            y: position.gridY,
            sharedPointId: sharedPoint.id,
          }, {
            x: centerX - pointSize / 2,
            y: centerY - pointSize / 2,
            width: pointSize,
            height: pointSize,
          }, (surfaceData) => {
            const appearance = resolveAppearance(surfaceData);
            const image = resolveImage(surfaceData, patterns?.sharedPoint, imagesRef.current.sharedPoint);
            if (image) {
              context.drawImage(image, centerX - pointSize / 2, centerY - pointSize / 2, pointSize, pointSize);
            } else {
              context.fillStyle = appearance?.mixedColor ?? '#9af2cd';
              context.fillRect(centerX - pointSize / 2, centerY - pointSize / 2, pointSize, pointSize);
            }
          });
        });
      });

      if (showCoordinates) for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) {
        context.fillStyle = '#d8ffea';
        context.fillText(`${x},${y}`, originX + x * pitch + 3, originY + y * pitch + 11);
      }

    };
    // At close range only a handful of cells are visible. Keep these vector sharp.
    if (repeatGrid || entityViewMode === 'entities' || density * pitch > 160) {
      render(target, rect);
    } else {
      const span = Math.max(2, Math.min(32, Math.floor(640 / (level * pitch)))) * pitch;
      const size = Math.ceil(span * level);
      const baseX = originX - gap, baseY = originY - gap;
      const endX = Math.min(rect.right, originX + contentWidth + gap);
      const endY = Math.min(rect.bottom, originY + contentHeight + gap);
      // Compare only visible chunks on document changes. The one-cell halo includes
      // neighbouring shared slots, so both sides of an edited boundary invalidate.
      const signature = (area: Rect) => {
        const range = gridRange(area, grid);
        const { edges, points } = nearby(range,true);
        const color = (data: IEntityContainer | undefined) => {
          const visible = data && filterContainer ? filterContainer(data) : data;
          return hasData(visible) ? resolveAppearance(visible)?.mixedColor ?? '+' : '-';
        };
        let result = 'tiles';
        for (let y = range.y0; y < range.y1; y++) for (let x = range.x0; x < range.x1; x++) {
          if (implicit && !implicit.attached.tiles.has(y*map.width+x)) continue;
          const tile = map.tiles[y * map.width + x];
          if (implicit) result += (y*map.width+x)+":";
          result += color(tile?.data);
          for (const dir of directions) result += color(tile?.edges[dir].data);
        }
        for (const edge of edges) result += JSON.stringify(edge.sides) + color(edge.edge.data);
        for (const point of points) result += JSON.stringify(point.positions) + color(point.point.data);
        return result;
      };
      target.save();
      target.beginPath();
      target.rect(baseX, baseY, contentWidth + gap * 2, contentHeight + gap * 2);
      target.clip();
      // Round neighbouring boundaries to the same physical pixel to avoid seams.
      const snap = (pos: number, offset: number) => (Math.round(pos * density + offset) - offset) / density;
      const transform = target.getTransform();
      for (let row = Math.max(0, Math.floor((rect.top - baseY) / span)); baseY + row * span < endY; row++) {
        for (let col = Math.max(0, Math.floor((rect.left - baseX) / span)); baseX + col * span < endX; col++) {
          const left = baseX + col * span, top = baseY + row * span;
          const area = { left, top, right: left + span, bottom: top + span };
          const bitmap = cache.get([level, col, row].join('/'), size, revision.current, () => signature(area), ctx => {
            ctx.resetTransform();
            ctx.fillStyle = '#07100d';
            ctx.fillRect(0, 0, size, size);
            ctx.scale(size / span, size / span);
            ctx.translate(-left, -top);
            render(ctx, area);
          });
          const x = snap(left, transform.e), y = snap(top, transform.f);
          target.drawImage(bitmap, x, y, snap(area.right, transform.e) - x, snap(area.bottom, transform.f) - y);
        }
      }
      target.restore();
    }
    entityRegionsRef.current = entityRegions;
  }, [
    grid, nearby, cache, view, contentWidth, contentHeight, spaceOpacity, filterContainer,
    map,
    cell,
    width,
    height,
    pitch,
    gap,
    sharedThickness,
    hasSharedLayer,
    pointSize,
    originX,
    originY,
    edgeThickness,
    showGrid,
    showCoordinates,
    imageRevision,
    getSharedEdgeVisualSides,
    entityTypeColors,
    entityViewMode,
    patterns,
    patternRendering,
    requestedTints,
    tintCache,
  ]);

  const drawOverlay = useCallback(() => {
    const canvas = selectionCanvasRef.current;
    if (!canvas || !view.current.width || !view.current.height) return;
    const context = prepareCanvas(canvas, view.current);
    if (paintDetails) {
      context.save();
      paintDetails(context, view.current, grid);
      context.restore();
    }
    const drawResolvedSelection = (item: DungeonMapSelection) => {
      let drawableSelection = !hasSharedLayer && (item.mode === 'shared' || item.mode === 'point') ? undefined : item;
      if (hasSharedLayer && item.mode === 'shared') {
        const selectedSharedEdge = item.sharedEdgeId ? sharedEdgeById.get(item.sharedEdgeId) : undefined;
        if (selectedSharedEdge) getSharedEdgeVisualSides(selectedSharedEdge).forEach((side) => {
          drawSelection(context, {
            mode: 'shared', x: side.x, y: side.y, direction: side.direction,
            sharedEdgeId: selectedSharedEdge.id,
          }, cell, gap, pitch, edgeThickness, sharedThickness, pointSize, originX, originY, map.width, map.height);
        });
        drawableSelection = undefined;
      } else if (hasSharedLayer && item.mode === 'point') {
        const selectedSharedPoint = item.sharedPointId ? sharedPointById.get(item.sharedPointId) : undefined;
        selectedSharedPoint?.positions.forEach((position) => {
          drawSelection(context, {
            mode: 'point', x: position.gridX, y: position.gridY,
            sharedPointId: selectedSharedPoint.id,
          }, cell, gap, pitch, edgeThickness, sharedThickness, pointSize, originX, originY, map.width, map.height);
        });
        drawableSelection = undefined;
      }
      if (drawableSelection) {
        drawSelection(
          context,
          drawableSelection,
          cell,
          gap,
          pitch,
          edgeThickness,
          sharedThickness,
          pointSize,
          originX,
          originY,
          map.width,
          map.height,
        );
      }
    };
    // One list represents both states: one item is a single selection, while
    // multiple items are a box selection. `selection` remains only as a legacy
    // fallback for consumers that have not migrated to the list API yet.
    const drawableSelections = selections ?? (selection ? [selection] : []);
    drawableSelections.forEach((item) => drawResolvedSelection(item));

    if (entityViewMode === 'entities') {
      entityRegionsRef.current.filter((region) => region.entity.id === selectedEntityId).forEach((region) => {
        context.save();
        context.strokeStyle = '#ffffff';
        context.lineWidth = 2.5;
        context.strokeRect(region.x - 2, region.y - 2, region.width + 4, region.height + 4);
        context.restore();
      });
      if (entityDragTarget) {
        context.save();
        context.globalAlpha = 0.85;
        drawSelection(
          context,
          entityDragTarget,
          cell,
          gap,
          pitch,
          edgeThickness,
          sharedThickness,
          pointSize,
          originX,
          originY,
          map.width,
          map.height,
        );
        context.restore();
      }
    }
  }, [
    paintDetails, grid, view,
    selection,
    selections,
    cell,
    width,
    height,
    pitch,
    gap,
    sharedThickness,
    hasSharedLayer,
    pointSize,
    originX,
    originY,
    edgeThickness,
    getSharedEdgeVisualSides,
    entityDragTarget,
    entityViewMode,
    selectedEntityId,
    sharedEdgeById,
    sharedPointById,
    map.height,
    map.width,
  ]);

  useLayoutEffect(() => {
    paint.current = () => {
      drawMap();
      drawOverlay();
      updateDragOverlay();
      controls?.scale(view.current.scale);
    };
  }, [paint, drawMap, drawOverlay, updateDragOverlay, controls, view]);
  useLayoutEffect(requestDraw, [drawMap, requestDraw]);
  useLayoutEffect(drawOverlay, [drawOverlay]);
  useLayoutEffect(() => {
    if (!controls) return;
    controls.refreshOverlay = drawOverlay;
    return () => { controls.refreshOverlay = undefined; };
  }, [controls, drawOverlay]);

  const canvasPoint = (event: React.PointerEvent<HTMLElement> | React.MouseEvent<HTMLElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const v = view.current;
    return {
      x: v.x + (event.clientX - bounds.left - bounds.width / 2) / v.scale,
      y: v.y + (event.clientY - bounds.top - bounds.height / 2) / v.scale,
    };
  };

  const combineSelections = (items: DungeonMapSelection[], append: boolean) => {
    if (!append) return items;
    const current = selections ?? (selection ? [selection] : []);
    const merged = new Map(current.map(item => [selectionIdentity(item), item]));
    for (const item of items) merged.set(selectionIdentity(item), item);
    return [...merged.values()];
  };

  const selectionsInBox = (box: DungeonMapDragBox) => {
    const left = Math.min(box.startX, box.endX);
    const right = Math.max(box.startX, box.endX);
    const top = Math.min(box.startY, box.endY);
    const bottom = Math.max(box.startY, box.endY);
    const contains = (x: number, y: number) => x >= left && x <= right && y >= top && y <= bottom;
    const intersects = (x: number, y: number, targetWidth: number, targetHeight: number) => (
      right >= x && left <= x + targetWidth && bottom >= y && top <= y + targetHeight
    );
    const range = gridRange({ left, top, right, bottom }, grid);
    const { x0, x1, y0, y1 } = range;
    const { edges, points } = nearby(range);
    const result: DungeonMapSelection[] = [];
    const allow = (mode: DungeonMapSelection['mode']) => selectionMode === 'all' || selectionMode === mode;
    // The map container is global and must only be selected explicitly through
    // map mode. It is intentionally excluded from the automatic "all" mode.
    if (selectionMode === 'map') {
      const mapPixelWidth = map.width * cell + Math.max(0, map.width - 1) * gap;
      const mapPixelHeight = map.height * cell + Math.max(0, map.height - 1) * gap;
      if (intersects(originX, originY, mapPixelWidth, mapPixelHeight)) {
        result.push({ mode: 'map', x: 0, y: 0 });
      }
    }
    if (allow('tile')) for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) {
      if (contains(originX + x * pitch + cell / 2, originY + y * pitch + cell / 2)) result.push({ mode: 'tile', x, y });
    }
    if (allow('edge')) for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) {
      directions.forEach((direction) => {
        const vector = directionVector[direction];
        const centerX = originX + x * pitch + cell / 2 + vector.x * (cell / 2 - edgeThickness / 2);
        const centerY = originY + y * pitch + cell / 2 + vector.y * (cell / 2 - edgeThickness / 2);
        if (contains(centerX, centerY)) result.push({ mode: 'edge', x, y, direction });
      });
    }
    if (allow('shared') && hasSharedLayer) edges.forEach((edge) => {
      const side = getSharedEdgeVisualSides(edge).find((candidate) => {
        const vector = directionVector[candidate.direction];
        return contains(
          originX + candidate.x * pitch + cell / 2 + vector.x * (cell / 2 + gap / 2),
          originY + candidate.y * pitch + cell / 2 + vector.y * (cell / 2 + gap / 2),
        );
      });
      if (side) result.push({ mode: 'shared', x: side.x, y: side.y, direction: side.direction, sharedEdgeId: edge.id });
    });
    if (allow('point') && hasSharedLayer) points.forEach((point) => {
      const position = point.positions.find((candidate) => contains(
        originX + gridPointPosition(candidate.gridX, map.width, cell, gap, pitch),
        originY + gridPointPosition(candidate.gridY, map.height, cell, gap, pitch),
      ));
      if (position) result.push({ mode: 'point', x: position.gridX, y: position.gridY, sharedPointId: point.id });
    });
    return canPick ? result.filter(canPick) : result;
  };

  const selectionContainsPoint = (item: DungeonMapSelection, localX: number, localY: number): boolean => {
    if (item.mode === 'map') {
      const mapPixelWidth = map.width * cell + Math.max(0, map.width - 1) * gap;
      const mapPixelHeight = map.height * cell + Math.max(0, map.height - 1) * gap;
      return localX >= originX && localX <= originX + mapPixelWidth
        && localY >= originY && localY <= originY + mapPixelHeight;
    }
    if (item.mode === 'tile') {
      const left = originX + item.x * pitch + edgeThickness;
      const top = originY + item.y * pitch + edgeThickness;
      const tileBodySize = Math.max(0, cell - edgeThickness * 2);
      return localX >= left && localX <= left + tileBodySize
        && localY >= top && localY <= top + tileBodySize;
    }
    if (item.mode === 'point') {
      const sharedPoint = item.sharedPointId ? sharedPointById.get(item.sharedPointId) : undefined;
      return Boolean(sharedPoint?.positions.some((position) => Math.hypot(
        localX - (originX + gridPointPosition(position.gridX, map.width, cell, gap, pitch)),
        localY - (originY + gridPointPosition(position.gridY, map.height, cell, gap, pitch)),
      ) <= pointSize / 2 + 5));
    }
    const visualSides = item.mode === 'shared'
      ? item.sharedEdgeId && sharedEdgeById.has(item.sharedEdgeId)
        ? getSharedEdgeVisualSides(sharedEdgeById.get(item.sharedEdgeId)!)
        : []
      : [{ x: item.x, y: item.y, direction: item.direction ?? 'north' }];
    return visualSides.some((side) => {
      const vector = directionVector[side.direction];
      const isShared = item.mode === 'shared';
      const centerX = originX + side.x * pitch + cell / 2
        + vector.x * (isShared ? cell / 2 + gap / 2 : cell / 2 - edgeThickness / 2);
      const centerY = originY + side.y * pitch + cell / 2
        + vector.y * (isShared ? cell / 2 + gap / 2 : cell / 2 - edgeThickness / 2);
      const tangentX = -vector.y;
      const tangentY = vector.x;
      const halfLength = cell / 2;
      const thickness = isShared ? sharedThickness : edgeThickness;
      return distanceToSegment(
        localX,
        localY,
        centerX - tangentX * halfLength,
        centerY - tangentY * halfLength,
        centerX + tangentX * halfLength,
        centerY + tangentY * halfLength,
      ) <= thickness / 2 + 5;
    });
  };

  const deselectAtPoint = (localX: number, localY: number) => {
    const currentSelections = selections ?? (selection ? [selection] : []);
    const priority: Record<DungeonMapSelection['mode'], number> = {
      point: 0, shared: 1, edge: 2, tile: 3, map: 4,
    };
    const hit = [...currentSelections]
      .sort((left, right) => priority[left.mode] - priority[right.mode])
      .find((item) => selectionContainsPoint(item, localX, localY));
    if (!hit) return;
    const hitIdentity = selectionIdentity(hit);
    const nextSelections = currentSelections.filter(
      (item) => selectionIdentity(item) !== hitIdentity,
    );
    onSelectionsChange?.(nextSelections);
    if (nextSelections[0]) onSelectionChange?.(nextSelections[0]);
  };

  const selectionAtPoint = useCallback((localX: number, localY: number, forceAutomatic = false): DungeonMapSelection => {
    const contentX = localX - originX;
    const contentY = localY - originY;
    const x = Math.min(map.width - 1, Math.max(0, Math.floor(contentX / pitch)));
    const y = Math.min(map.height - 1, Math.max(0, Math.floor(contentY / pitch)));
    const offsetX = contentX - x * pitch;
    const offsetY = contentY - y * pitch;
    const direction = ([
      ['north', offsetY],
      ['east', cell - offsetX],
      ['south', cell - offsetY],
      ['west', offsetX],
    ] as [DungeonMapDirection, number][]).sort((a, b) => a[1] - b[1])[0][0];
    const { edges, points } = nearby(gridRange({
      left: localX - 5, right: localX + 5, top: localY - 5, bottom: localY + 5,
    }, grid));
    const sharedHit = edges
      .filter(() => hasSharedLayer)
      .flatMap((edge) => getSharedEdgeVisualSides(edge).map((side) => {
        const vector = directionVector[side.direction];
        const centerX = originX + side.x * pitch + cell / 2 + vector.x * (cell / 2 + gap / 2);
        const centerY = originY + side.y * pitch + cell / 2 + vector.y * (cell / 2 + gap / 2);
        const tangentX = -vector.y;
        const tangentY = vector.x;
        const halfLength = cell / 2;
        return {
          edge,
          side,
          distance: distanceToSegment(
            localX,
            localY,
            centerX - tangentX * halfLength,
            centerY - tangentY * halfLength,
            centerX + tangentX * halfLength,
            centerY + tangentY * halfLength,
          ),
        };
      }))
      .sort((left, right) => left.distance - right.distance)[0];
    const sharedEdge = sharedHit && sharedHit.distance <= sharedThickness / 2 + 5
      ? sharedHit
      : undefined;
    const sharedPointHit = (hasSharedLayer ? points : [])
      .flatMap((point) => point.positions.map((position) => ({
        point,
        position,
        distance: Math.hypot(
          localX - (originX + gridPointPosition(position.gridX, map.width, cell, gap, pitch)),
          localY - (originY + gridPointPosition(position.gridY, map.height, cell, gap, pitch)),
        ),
      })))
      .sort((left, right) => left.distance - right.distance)[0];
    const sharedPoint = sharedPointHit && sharedPointHit.distance <= pointSize / 2 + 5
      ? sharedPointHit.point
      : undefined;
    const directionDistance = Math.max(0, Math.min(
      direction === 'north' ? offsetY
        : direction === 'east' ? cell - offsetX
          : direction === 'south' ? cell - offsetY
            : offsetX,
      cell,
    ));
    const singleEdgeIsHit = edgeThickness > 0 && directionDistance <= edgeThickness + 5;
    const automaticSelection: DungeonMapSelection = sharedPoint
      ? {
          mode: 'point',
          x: sharedPointHit.position.gridX,
          y: sharedPointHit.position.gridY,
          sharedPointId: sharedPoint.id,
        }
      : sharedEdge
        ? {
            mode: 'shared',
            x: sharedEdge.side.x,
            y: sharedEdge.side.y,
            direction: sharedEdge.side.direction,
            sharedEdgeId: sharedEdge.edge.id,
          }
        : singleEdgeIsHit
          ? { mode: 'edge', x, y, direction }
          : { mode: 'tile', x, y };
    if (forceAutomatic || selectionMode === 'all') return automaticSelection;
    if (selectionMode === 'map') return { mode: 'map', x: 0, y: 0 };
    if (selectionMode === 'tile') return { mode: 'tile', x, y };
    if (selectionMode === 'shared') {
      return sharedEdge
        ? {
            mode: 'shared',
            x: sharedEdge.side.x,
            y: sharedEdge.side.y,
            direction: sharedEdge.side.direction,
            sharedEdgeId: sharedEdge.edge.id,
          }
        : { mode: 'shared', x, y, direction };
    }
    if (selectionMode === 'point') {
      return sharedPoint
        ? {
            mode: 'point',
            x: sharedPointHit.position.gridX,
            y: sharedPointHit.position.gridY,
            sharedPointId: sharedPoint.id,
          }
        : { mode: 'point', x, y };
    }
    return { mode: 'edge', x, y, direction };
  }, [
    cell,
    edgeThickness,
    gap,
    getSharedEdgeVisualSides,
    hasSharedLayer,
    map.height,
    nearby, grid,
    map.width,
    originX,
    originY,
    pitch,
    pointSize,
    selectionMode,
    sharedThickness,
  ]);

  const pick = (event: React.MouseEvent<HTMLElement>) => {
    const { x, y } = canvasPoint(event);
    if (x < originX - gap || y < originY - gap ||
      x > originX + contentWidth + gap || y > originY + contentHeight + gap) return;
    const item = selectionAtPoint(x, y);
    if (canPick && !canPick(item)) return;
    return item;
  };

  const paintCell = (event: React.PointerEvent<HTMLElement>) => {
    const point = canvasPoint(event);
    const x = Math.floor((point.x - originX + gap/2) / pitch);
    const y = Math.floor((point.y - originY + gap/2) / pitch);
    if (x >= 0 && x < map.width && y >= 0 && y < map.height) return { x, y };
  };
  const cancelStroke = useCallback(() => {
    if (stroke.current === undefined) return;
    stroke.current = undefined;
    busy.current = false;
    onPaint?.('cancel');
  }, [onPaint,busy]);

  const clearEntityDrag = () => {
    entityDragRef.current = undefined;
    setEntityDragTarget(undefined);
    const overlay = entityDragOverlayRef.current;
    if (overlay) overlay.style.display = 'none';
  };

  useEffect(() => {
    const root = host.current!;
    const cancel = () => {
      cancelStroke();
      if (!busy.current && !pan.current && !dragBoxRef.current && !entityDragRef.current) return;
      busy.current = false;
      pan.current = undefined;
      root.style.cursor = space.current ? 'grab' : '';
      suppressClickRef.current = true;
      clearDragBox();
      clearEntityDrag();
    };
    root.addEventListener('cancel-dungeon-drag', cancel);
    window.addEventListener('blur', cancel);
    return () => {
      root.removeEventListener('cancel-dungeon-drag', cancel);
      window.removeEventListener('blur', cancel);
    };
  }, [busy, host, pan, space, clearDragBox, cancelStroke]);

  const updateEntityDragOverlay = (point: { x: number; y: number }, entityId: string, copy: boolean) => {
    const overlay = entityDragOverlayRef.current;
    if (!overlay) return;
    overlay.textContent = `${copy ? '复制' : '移动'} ${entityId}`;
    overlay.style.display = 'block';
    overlay.style.left = `${Math.max(0, Math.min(width - 150, point.x + 10))}px`;
    overlay.style.top = `${Math.max(0, Math.min(height - 26, point.y + 10))}px`;
  };

  return (
    <div
      ref={host}
      className={className}
      style={{
        display: 'block',
        width: viewportKey === undefined ? width * displayScale : '100%',
        height: viewportKey === undefined ? height * displayScale : '100%',
        overflow: 'hidden',
        maxWidth: 'none',
        flex: 'none',
        ...style,
        position: style?.position && style.position !== 'static' ? style.position : 'relative',
      }}
    >
      <canvas
        ref={mapCanvasRef}
        data-dungeon-map-canvas-layer="map"
        aria-hidden="true"
        style={{
          display: 'block',
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
        }}
      />
      <canvas
        ref={selectionCanvasRef}
        data-dungeon-map-canvas-layer="selection"
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          display: 'block',
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
        }}
      />
      <div
        ref={dragOverlayRef}
        aria-hidden="true"
        style={{
          position: 'absolute',
          display: 'none',
          boxSizing: 'border-box',
          border: '1.5px dashed',
          pointerEvents: 'none',
        }}
      />
      <div
        ref={entityDragOverlayRef}
        aria-hidden="true"
        style={{
          position: 'absolute',
          display: 'none',
          zIndex: 3,
          maxWidth: 150,
          overflow: 'hidden',
          padding: '4px 7px',
          border: '1px solid rgba(103, 232, 249, .72)',
          borderRadius: 6,
          color: '#e6fcff',
          background: 'rgba(5, 31, 35, .92)',
          boxShadow: '0 6px 18px rgba(0,0,0,.32)',
          font: '10px Consolas, monospace',
          pointerEvents: 'none',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      />
      <div
      onPointerDown={(event) => {
        if (viewportKey !== undefined && (event.button === 1 || (space.current && event.button === 0))) {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          pan.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
          host.current!.style.cursor = 'grabbing';
          suppressClickRef.current = true;
          return;
        }
        if (event.button !== 0 && event.button !== 2) return;
        if (onPaint && event.button === 0) {
          const cell = paintCell(event);
          suppressClickRef.current = true;
          if (!cell) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          stroke.current = event.pointerId;
          busy.current = true;
          onPaint('start',cell);
          return;
        }
        // A drag does not consistently emit a trailing click in every browser.
        // Never let a stale suppression flag consume the user's next real click.
        busy.current = true;
        suppressClickRef.current = false;
        const point = canvasPoint(event);
        if (entityViewMode === 'entities' && event.button === 0) {
          const region = [...entityRegionsRef.current]
            .reverse()
            .find((candidate) => point.x >= candidate.x
              && point.x <= candidate.x + candidate.width
              && point.y >= candidate.y
              && point.y <= candidate.y + candidate.height);
          if (region) {
            event.currentTarget.setPointerCapture(event.pointerId);
            entityDragRef.current = {
              entityId: region.entity.id,
              source: region.location,
              startX: point.x,
              startY: point.y,
              endX: point.x,
              endY: point.y,
              copy: event.altKey,
              target: region.location,
            };
            setEntityDragTarget(region.location);
            onEntitySelect?.(region.entity.id, region.location);
            updateEntityDragOverlay(point, region.entity.id, event.altKey);
            return;
          }
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        dragBoxRef.current = {
          startX: point.x,
          startY: point.y,
          endX: point.x,
          endY: point.y,
          operation: event.button === 2 ? 'deselect' : 'select',
        };
        scheduleDragOverlay();
      }}
      onPointerLeave={() => { if (!busy.current) onPaint?.('hover'); }}
      onPointerMove={(event) => {
        if (stroke.current === event.pointerId) {
          onPaint?.('move', paintCell(event));
          return;
        }
        if (!event.buttons) onPaint?.('hover', paintCell(event));
        const start = pan.current;
        if (start && start.id === event.pointerId) {
          const v = view.current;
          v.fit = false;
          v.x -= (event.clientX - start.x) / v.scale;
          v.y -= (event.clientY - start.y) / v.scale;
          start.x = event.clientX;
          start.y = event.clientY;
          requestDraw();
          return;
        }
        const entityDrag = entityDragRef.current;
        if (entityDrag && event.currentTarget.hasPointerCapture(event.pointerId)) {
          const point = canvasPoint(event);
          const target = selectionAtPoint(point.x, point.y, true);
          entityDrag.endX = point.x;
          entityDrag.endY = point.y;
          entityDrag.target = target;
          setEntityDragTarget(target);
          updateEntityDragOverlay(point, entityDrag.entityId, entityDrag.copy);
          return;
        }
        const dragBox = dragBoxRef.current;
        if (!dragBox || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const point = canvasPoint(event);
        dragBox.endX = point.x;
        dragBox.endY = point.y;
        scheduleDragOverlay();
      }}
      onLostPointerCapture={() => {
        cancelStroke();
        busy.current = false;
        pan.current = undefined;
        host.current!.style.cursor = space.current ? 'grab' : '';
        if (dragBoxRef.current) clearDragBox();
        if (entityDragRef.current) clearEntityDrag();
      }}
      onPointerCancel={() => {
        cancelStroke();
        if (entityDragRef.current) clearEntityDrag();
        clearDragBox();
      }}
      onPointerUp={(event) => {
        busy.current = false;
        if (stroke.current === event.pointerId) {
          stroke.current = undefined;
          onPaint?.('end', paintCell(event));
          return;
        }
        if (pan.current) return;
        const entityDrag = entityDragRef.current;
        if (entityDrag) {
          const point = canvasPoint(event);
          const finished = { ...entityDrag, endX: point.x, endY: point.y };
          const distance = Math.hypot(finished.endX - finished.startX, finished.endY - finished.startY);
          const target = finished.target ?? selectionAtPoint(point.x, point.y, true);
          clearEntityDrag();
          suppressClickRef.current = true;
          window.setTimeout(() => {
            suppressClickRef.current = false;
          }, 0);
          if (distance * view.current.scale < 5) {
            onEntitySelect?.(finished.entityId, finished.source);
            return;
          }
          onEntityMove?.({
            entityId: finished.entityId,
            from: finished.source,
            to: target,
            copy: finished.copy,
          });
          return;
        }
        const dragBox = dragBoxRef.current;
        if (!dragBox) return;
        const point = canvasPoint(event);
        const finished = { ...dragBox, endX: point.x, endY: point.y };
        const distance = Math.hypot(finished.endX - finished.startX, finished.endY - finished.startY);
        clearDragBox();
        if (finished.operation === 'deselect') {
          if (distance * view.current.scale < 5) {
            deselectAtPoint(point.x, point.y);
            return;
          }
          const deselectedIdentities = new Set(selectionsInBox(finished).map(selectionIdentity));
          const currentSelections = selections ?? (selection ? [selection] : []);
          const nextSelections = currentSelections.filter(
            (item) => !deselectedIdentities.has(selectionIdentity(item)),
          );
          onSelectionsChange?.(nextSelections);
          if (nextSelections[0]) onSelectionChange?.(nextSelections[0]);
          return;
        }
        if (distance * view.current.scale < 5) return;
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
        const nextSelections = combineSelections(selectionsInBox(finished), event.shiftKey);
        onSelectionsChange?.(nextSelections);
        if (nextSelections[0]) onSelectionChange?.(nextSelections[0]);
      }}
      onContextMenu={event => event.preventDefault()}
      onDoubleClick={event => {
        if (onPaint || !onIsolate || event.button !== 0 || event.shiftKey || space.current) return;
        const item = pick(event);
        if (item) onIsolate(item);
      }}
      onClick={(event) => {
        if (suppressClickRef.current) {
          suppressClickRef.current = false;
          return;
        }
        const nextSelection = pick(event);
        if (!nextSelection) return;
        const { x: localX, y: localY } = canvasPoint(event);
        const x = Math.max(0, Math.min(map.width - 1, Math.floor((localX - originX) / pitch)));
        const y = Math.max(0, Math.min(map.height - 1, Math.floor((localY - originY) / pitch)));
        onSelectionChange?.(nextSelection);
        onSelectionsChange?.(combineSelections([nextSelection], event.shiftKey));
        onTileClick?.(x, y, map.tiles[y * map.width + x]);
      }}
      style={{
        position: 'absolute',
        inset: 0,
        display: 'block',
        width: '100%',
        height: '100%',
        cursor: onPaint && !pan.current ? 'crosshair' : undefined,
        touchAction: 'none',
      }}
      />
    </div>
  );
};

export const DungeonMapCanvas = React.memo(DungeonMapCanvasComponent);
