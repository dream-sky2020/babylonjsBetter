import {visualDeclarations} from '../../../core/visual-object/visualObjects.ts';
import {parseSceneEnvironmentPresetLibrary} from '../../../core/scene/sceneEnvironment.parser.ts';
import {resolveDungeonMapTileWorldLayout,type DungeonMapTileLayoutSettings} from '../../../core/scene/dungeonMapSceneLayout.ts';
import { previewVisuals } from './visualPreview';
import { readDungeonEntityVisuals } from '../../../core/dungeon-visual-object/dungeonVisualDocument.ts';
import { mapCells } from './mapCells';
import { offsetTile } from '../../../core/dungeon-space/dungeonCells.ts';
import type { ViewportControls } from '@/core/ui/useDungeonViewport';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { IEntity, IEntityContainer } from '@/core/entity';
import { DungeonMapDocumentQuery, type DungeonMapData, type DungeonMapDocumentV2, type DungeonMapDirection } from '@/core/map';
import type { DungeonMapEntityTypeColors } from '@/core/ui/dungeon-map-svg-tint';
import type { DungeonMapEntityMove, DungeonMapSelection, DungeonMapSelectionMode } from '@/core/ui/DungeonMapCanvas';
import {
  createDungeonMapCanvasView,
  createLegacyDungeonMapCanvasView,
  type DungeonMapCanvasView,
} from '@/core/ui/dungeon-map-canvas-view';
import {
  DUNGEON_MAP_ENTITY_BASE_Z,
  DUNGEON_MAP_ENTITY_DEPTH_STEP,
  layoutDungeonMapEntityDepthStack,
} from '@/core/ui/dungeon-map-entity-stack';
import {
  dungeonMapSpaceMetrics,
  dungeonMapTopologyColors,
  northTileSidePolygon,
} from '@/core/ui/dungeon-map-space-geometry';
import { createDungeonMapEntityVisual, type DungeonMapEntityVisual } from './dungeonMapCanvas3DVisual';

type Props = {
  document?: DungeonMapDocumentV2;
  map?: DungeonMapData;
  entityTypeColors: DungeonMapEntityTypeColors;
  selections: DungeonMapSelection[];
  selectedEntityId: string;
  selectionMode: DungeonMapSelectionMode;
  showGrid: boolean;
  showCoordinates: boolean;
  cellSize: number;
  edgeThicknessRatio: number;
  sharedEdgeThicknessRatio: number;
  viewportKey: string;
  controls: ViewportControls;
  onSelectionsChange: (selections: DungeonMapSelection[]) => void;
  onEntitySelect: (entityId: string, location: DungeonMapSelection) => void;
  onEntityMove: (move: DungeonMapEntityMove) => void;
};

type EntityPick = {
  offset?: {x:number;y:number};
  kind: 'entity';
  entityId: string;
  entityType: string;
  label: string;
  location: DungeonMapSelection;
};
type SpacePick = { kind: 'space'; location: DungeonMapSelection };
type ScenePick = EntityPick | SpacePick;
type EntitySlot = {
  key: string;
  shapeKey: string;
  entity: IEntity;
  label: string;
  color: string;
  location: DungeonMapSelection;
  x: number;
  y: number;
  z: number;
};
type EntityInstance = {
  key: string;
  shapeKey: string;
  visual: DungeonMapEntityVisual;
  pick: EntityPick;
};
type SceneInputs = Props & {
  showScene:boolean; showLights:boolean; showVisuals:boolean; showCollisions:boolean; showAnchors:boolean;
  view: DungeonMapCanvasView | null;
};

type SpaceMetrics = ReturnType<typeof dungeonMapSpaceMetrics>;
const directionVector: Record<DungeonMapDirection, { x: number; y: number }> = {
  north: { x: 0, y: 1 }, east: { x: 1, y: 0 },
  south: { x: 0, y: -1 }, west: { x: -1, y: 0 },
};
const locationKey = (location: DungeonMapSelection) => {
  if (location.mode === 'shared') return `shared:${location.sharedEdgeId}`;
  if (location.mode === 'point') return `point:${location.sharedPointId}`;
  return `${location.mode}:${location.x}:${location.y}:${location.direction ?? ''}`;
};
const visualKey = (entityId: string, location: DungeonMapSelection) => (
  `${entityId}|${location.mode}:${location.x}:${location.y}:${location.direction ?? ''}:${location.sharedEdgeId ?? location.sharedPointId ?? ''}`
);
const tileXY = (view: DungeonMapCanvasView, metrics: SpaceMetrics, x: number, y: number) => ({
  x: (x - (view.width - 1) / 2) * metrics.pitch,
  y: ((view.height - 1) / 2 - y) * metrics.pitch,
});
const locationXY = (view: DungeonMapCanvasView, metrics: SpaceMetrics, location: DungeonMapSelection) => {
  if (location.mode === 'map') return { x: 0, y: view.height * metrics.pitch / 2 + 0.85 };
  if (location.mode === 'point') return {
    x: (location.x - view.width / 2) * metrics.pitch,
    y: (view.height / 2 - location.y) * metrics.pitch,
  };
  const center = tileXY(view, metrics, location.x, location.y);
  if (location.mode === 'edge' || location.mode === 'shared') {
    const vector = directionVector[location.direction ?? 'north'];
    const distance = location.mode === 'shared'
      ? (metrics.cell + metrics.gap) / 2
      : (metrics.cell - metrics.edgeThickness) / 2;
    return { x: center.x + vector.x * distance, y: center.y + vector.y * distance };
  }
  return center;
};

/** One attachment may have multiple visual positions on a wrapped map. */
const collectEntitySlots = (
  view: DungeonMapCanvasView,
  document: DungeonMapDocumentV2 | undefined,
  map: DungeonMapData | undefined,
  colors: DungeonMapEntityTypeColors,
  metrics: SpaceMetrics,
) => {
  const slots: EntitySlot[] = [];
  const idsByLocation = new Map<string, string[]>();
  const add = (data: IEntityContainer | undefined, location: DungeonMapSelection) => {
    const layers = layoutDungeonMapEntityDepthStack(data);
    idsByLocation.set(locationKey(location), layers.map(({ entity }) => entity.id));
    const xy = locationXY(view, metrics, location);
    layers.forEach(({ entity, z }, index) => {
      const label = entity.name?.trim() || entity.entityType || entity.id;
      const color = colors[entity.entityType] ?? '#94a3b8';
      slots.push({
        key: visualKey(entity.id, location),
        shapeKey: `${location.mode}|${location.direction ?? ''}|${label}|${color}|${entity.enabled !== false}|${metrics.edgeThickness}|${metrics.sharedThickness}`,
        entity, label, color, location,
        x: xy.x - index * 0.035,
        y: xy.y + index * 0.035,
        z,
      });
    });
  };
  view.tiles.forEach((tile) => {
    add(tile.data, { mode: 'tile', x: tile.x, y: tile.y });
    (['north', 'east', 'south', 'west'] as const).forEach((direction) => {
      add(tile.edges[direction].data, { mode: 'edge', x: tile.x, y: tile.y, direction });
    });
  });
  if (metrics.hasSharedLayer) view.sharedEdges.forEach((edge) => {
    const seen = new Set<string>();
    edge.sides.forEach((side) => {
      const location: DungeonMapSelection = {
        mode: 'shared', x: side.x, y: side.y, direction: side.direction, sharedEdgeId: edge.id,
      };
      const xy = locationXY(view, metrics, location);
      const positionKey = `${Math.round(xy.x * 1000)}:${Math.round(xy.y * 1000)}`;
      if (seen.has(positionKey)) return;
      seen.add(positionKey);
      add(edge.edge.data, location);
    });
  });
  if (metrics.hasSharedLayer) view.sharedPoints.forEach((point) => {
    point.positions.forEach((position) => {
      add(point.point.data, {
        mode: 'point', x: position.gridX, y: position.gridY, sharedPointId: point.id,
      });
    });
  });
  const mapData = document
    ? new DungeonMapDocumentQuery(document).getContainerAt({ kind: 'map' })
    : map?.data;
  add(mapData, { mode: 'map', x: 0, y: 0 });
  return { slots, idsByLocation };
};

const topologyKey = (view: DungeonMapCanvasView, metrics: SpaceMetrics, showGrid: boolean, showCoordinates: boolean, hitPadding: number) => (
  JSON.stringify([
    view.width, view.height, metrics.edgeThickness, metrics.sharedThickness, showGrid, showCoordinates, hitPadding,
    view.tiles.map((tile) => [tile.x, tile.y]),
    view.sharedEdges.map((edge) => [edge.id, edge.sides]),
    view.sharedPoints.map((point) => [point.id, point.positions]),
  ])
);

export const DungeonMapCanvas3D = (props: Props) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const runtimeRef = useRef<{
    sync: (inputs: SceneInputs) => void;
    highlight: (inputs: SceneInputs) => void;
    reset: () => void;
    invalidate: () => void;
  } | null>(null);
  const [showScene,toggleScene]=useState(false);
  const [showLights,toggleLights]=useState(false);
  const [showVisuals,toggleVisuals]=useState(true);
  const [showCollisions,toggleCollisions]=useState(true);
  const [showAnchors,toggleAnchors]=useState(false);
  const [hover, setHover] = useState('');
  const [error, setError] = useState('');
  const view = useMemo(() => {
    if (props.document) return createDungeonMapCanvasView(props.document);
    if (props.map) return createLegacyDungeonMapCanvasView(props.map);
    return null;
  }, [props.document, props.map]);
  const latestRef = useRef<SceneInputs>({ ...props, view,showVisuals,showCollisions,showAnchors,showScene,showLights });
  latestRef.current = { ...props, view,showVisuals,showCollisions,showAnchors,showScene,showLights };

  useEffect(() => {
    const host = hostRef.current;
    const firstView = latestRef.current.view;
    if (!host || !firstView) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch (cause) {
      setError(`无法启动 Three.js：${cause instanceof Error ? cause.message : String(cause)}`);
      return;
    }
    setError('');
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor('#07100d');
    renderer.domElement.className = 'dungeon-map-3d__canvas';
    renderer.domElement.setAttribute('aria-label', '3D 实体展开地图；拖动空白处旋转，滚轮缩放，拖动实体移动，Alt 拖动复制');
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#07100d');
    scene.add(new THREE.HemisphereLight(0xe6fff1, 0x274538, 2.1));
    const sun = new THREE.DirectionalLight(0xffffff, 2.3);
    sun.position.set(-6, -8, 14);
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0x7ee8bb, 0.65);
    fill.position.set(7, 5, 8);
    scene.add(fill);

    const firstMetrics = dungeonMapSpaceMetrics(1, latestRef.current.edgeThicknessRatio, latestRef.current.sharedEdgeThicknessRatio);
    const span = Math.max(firstView.width, firstView.height, 4) * firstMetrics.pitch;
    const camera = new THREE.OrthographicCamera(-span, span, span, -span, 0.01, span * 15);
    camera.up.set(0, 0, 1);
    const initialTarget = new THREE.Vector3(0, 0, 0.4);
    const initialPosition = new THREE.Vector3(span * 0.65, -span * 0.9, span * 1.08 + initialTarget.z);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.minPolarAngle = 0.16;
    controls.maxPolarAngle = 1.45;
    controls.minZoom = 0.35;
    controls.maxZoom = 6;
    let frame = 0;
    const invalidate = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        controls.update();
        renderer.render(scene, camera);
        props.controls.scale(camera.zoom);
      });
    };
    controls.addEventListener('change', invalidate);
    props.controls.navigate = action => {
      if (action === 'locate' || action === 'focus') {
        const current = latestRef.current;
        const item = current.selections[0];
        if (!item || !current.view) return;
        const xy = locationXY(current.view, dungeonMapSpaceMetrics(1, current.edgeThicknessRatio, current.sharedEdgeThicknessRatio), item);
        const shift = new THREE.Vector3(xy.x - controls.target.x, xy.y - controls.target.y, 0);
        camera.position.add(shift);
        controls.target.add(shift);
        invalidate();
        return;
      }
      const zoom = typeof action === 'number' ? action : action === 'in' ? camera.zoom * 1.25 : camera.zoom / 1.25;
      camera.zoom = THREE.MathUtils.clamp(zoom, controls.minZoom, controls.maxZoom);
      camera.updateProjectionMatrix();
      invalidate();
    };
    const reset = () => {
      camera.position.copy(initialPosition);
      controls.target.copy(initialTarget);
      camera.zoom = 1;
      invalidate();
      camera.updateProjectionMatrix();
      controls.update();
    };
    reset();
    const key = 'dungeon-map-canvas-lab:camera3d:v1:' + props.viewportKey;
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
      if (Array.isArray(saved) && saved.length === 7 && saved.every(Number.isFinite)) {
        camera.position.fromArray(saved);
        controls.target.fromArray(saved, 3);
        props.controls.navigate(saved[6]);
        controls.update();
      }
    } catch { /* optional */ }
    const save = () => {
      try { sessionStorage.setItem(key, JSON.stringify([...camera.position.toArray(), ...controls.target.toArray(), camera.zoom])); }
      catch { /* optional */ }
    };
    window.addEventListener('pagehide', save);

    const resize = () => {
      invalidate();
      const width = Math.max(host.clientWidth, 1);
      const height = Math.max(host.clientHeight, 1);
      renderer.setSize(width, height, false);
      const frameHeight = span * 1.8;
      camera.left = -frameHeight * width / height / 2;
      camera.right = frameHeight * width / height / 2;
      camera.top = frameHeight / 2;
      camera.bottom = -frameHeight / 2;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    const picks = new WeakMap<THREE.Object3D, ScenePick>();
    let environment:ReturnType<typeof previewVisuals>|undefined;
    let environmentKey='';
    let environmentVersion=0;
    const previews=new Map<string, ReturnType<typeof previewVisuals>&{signature:string}>();
    const entities = new Map<string, EntityInstance>();
    let entityMeshes: THREE.Object3D[] = [];
    let spaceMeshes: THREE.Object3D[] = [];
    let spaceMaterials = new Map<string, THREE.MeshBasicMaterial[]>();
    let idsByLocation = new Map<string, string[]>();
    let lastTopologyKey = '';
    let topologyGroup = new THREE.Group();
    scene.add(topologyGroup);
    let topologyResources: Array<{ dispose: () => void }> = [];

    const rebuildTopology = (nextView: DungeonMapCanvasView, metrics: SpaceMetrics, showGrid: boolean, showCoordinates: boolean, hitPadding: number) => {
      const key = topologyKey(nextView, metrics, showGrid, showCoordinates, hitPadding);
      if (key === lastTopologyKey) return;
      lastTopologyKey = key;
      scene.remove(topologyGroup);
      topologyResources.forEach((resource) => resource.dispose());
      topologyGroup = new THREE.Group();
      scene.add(topologyGroup);
      topologyResources = [];
      spaceMeshes = [];
      spaceMaterials = new Map();
      const borderPositions: number[] = [];
      const addSpace = (
        location: DungeonMapSelection, shape: THREE.BufferGeometry,
        color: string, opacity: number, surfaceZ: number,
        hitWidth?: number, hitDepth?: number, customHitShape?: THREE.BufferGeometry,
      ) => {
        const xy = locationXY(nextView, metrics, location);
        const surface = new THREE.MeshBasicMaterial({
          color,
          side: THREE.DoubleSide, transparent: opacity < 1, opacity, depthWrite: opacity > 0,
        });
        surface.userData.baseOpacity = opacity;
        surface.userData.baseColor = color;
        topologyResources.push(shape, surface);
        const mesh = new THREE.Mesh(shape, surface);
        mesh.position.set(xy.x, xy.y, surfaceZ);
        topologyGroup.add(mesh);
        picks.set(mesh, { kind: 'space', location });
        spaceMeshes.push(mesh);
        if (showGrid && (location.mode === 'edge' || (location.mode === 'tile' && surfaceZ === -0.03))) {
          const borderShape = new THREE.EdgesGeometry(shape);
          const positions = borderShape.getAttribute('position');
          for (let index = 0; index < positions.count; index += 1) {
            borderPositions.push(
              positions.getX(index) + xy.x,
              positions.getY(index) + xy.y,
              positions.getZ(index) + surfaceZ + 0.001,
            );
          }
          borderShape.dispose();
        }
        const matching = spaceMaterials.get(locationKey(location)) ?? [];
        matching.push(surface);
        spaceMaterials.set(locationKey(location), matching);
        if (customHitShape || (hitWidth !== undefined && hitDepth !== undefined)) {
          const hitShape = customHitShape ?? new THREE.PlaneGeometry(hitWidth!, hitDepth!);
          const hitMaterial = new THREE.MeshBasicMaterial({
            side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false,
          });
          topologyResources.push(hitShape, hitMaterial);
          const hitMesh = new THREE.Mesh(hitShape, hitMaterial);
          hitMesh.position.set(xy.x, xy.y, surfaceZ + 0.002);
          // Raycaster sees both layers; the camera skips the invisible picking layer.
          hitMesh.layers.set(1);
          topologyGroup.add(hitMesh);
          picks.set(hitMesh, { kind: 'space', location });
          spaceMeshes.push(hitMesh);
        }
      };
      const rectangle = (width: number, depth: number) => new THREE.PlaneGeometry(width, depth);
      const segmentHitShape = (length: number, radius: number, horizontal: boolean) => {
        const polygon = new THREE.Shape();
        const points: { x: number; y: number }[] = [];
        for (let index = 0; index <= 12; index += 1) {
          const angle = -Math.PI / 2 + index * Math.PI / 12;
          points.push({ x: length / 2 + Math.cos(angle) * radius, y: Math.sin(angle) * radius });
        }
        for (let index = 0; index <= 12; index += 1) {
          const angle = Math.PI / 2 + index * Math.PI / 12;
          points.push({ x: -length / 2 + Math.cos(angle) * radius, y: Math.sin(angle) * radius });
        }
        const oriented = points.map(({ x, y }) => horizontal ? { x, y } : { x: -y, y: x });
        polygon.moveTo(oriented[0].x, oriented[0].y);
        oriented.slice(1).forEach((point) => polygon.lineTo(point.x, point.y));
        polygon.closePath();
        return new THREE.ShapeGeometry(polygon);
      };
      const sideShape = (direction: DungeonMapDirection) => {
        const rotation = { north: 0, east: -Math.PI / 2, south: Math.PI, west: Math.PI / 2 }[direction];
        const vector = directionVector[direction];
        const centerDistance = (metrics.cell - metrics.edgeThickness) / 2;
        const points = northTileSidePolygon(metrics.cell, metrics.edgeThickness).map(({ x, y }) => ({
          x: x * Math.cos(rotation) + y * Math.sin(rotation) - vector.x * centerDistance,
          y: x * Math.sin(rotation) - y * Math.cos(rotation) - vector.y * centerDistance,
        }));
        const polygon = new THREE.Shape();
        polygon.moveTo(points[0].x, points[0].y);
        points.slice(1).forEach((point) => polygon.lineTo(point.x, point.y));
        polygon.closePath();
        return new THREE.ShapeGeometry(polygon);
      };
      const addCoordinate = (x: number, y: number, z: number) => {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 64;
        const context = canvas.getContext('2d');
        if (context) {
          context.fillStyle = '#d8ffea';
          context.font = 'bold 34px sans-serif';
          context.textAlign = 'center';
          context.textBaseline = 'middle';
          context.fillText(`${x},${y}`, 128, 32);
        }
        const texture = new THREE.CanvasTexture(canvas);
        const shape = new THREE.PlaneGeometry(0.32, 0.08);
        const surface = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
        topologyResources.push(texture, shape, surface);
        const label = new THREE.Mesh(shape, surface);
        const xy = tileXY(nextView, metrics, x, y);
        label.position.set(xy.x - metrics.cell * 0.26, xy.y + metrics.cell * 0.31, z);
        topologyGroup.add(label);
      };
      nextView.tiles.forEach((tile) => {
        const tileLocation: DungeonMapSelection = { mode: 'tile', x: tile.x, y: tile.y };
        addSpace(tileLocation, rectangle(metrics.cell, metrics.cell), dungeonMapTopologyColors.background, 1, -0.06);
        addSpace(tileLocation, rectangle(metrics.tileBodySize, metrics.tileBodySize),
          dungeonMapTopologyColors.tile, showGrid ? 1 : 0, -0.03);
        if (showCoordinates) addCoordinate(tile.x, tile.y, 0.035);
        (['north', 'east', 'south', 'west'] as const).forEach((direction) => {
          const horizontal = direction === 'north' || direction === 'south';
          addSpace({ mode: 'edge', x: tile.x, y: tile.y, direction }, sideShape(direction),
            dungeonMapTopologyColors.side, showGrid ? 1 : 0, -0.015,
            horizontal ? metrics.cell : metrics.edgeThickness + hitPadding * 2,
            horizontal ? metrics.edgeThickness + hitPadding * 2 : metrics.cell);
        });
      });
      if (metrics.hasSharedLayer) nextView.sharedEdges.forEach((edge) => {
        const seen = new Set<string>();
        edge.sides.forEach((side) => {
          const location: DungeonMapSelection = {
            mode: 'shared', x: side.x, y: side.y, direction: side.direction, sharedEdgeId: edge.id,
          };
          const xy = locationXY(nextView, metrics, location);
          const positionKey = `${Math.round(xy.x * 1000)}:${Math.round(xy.y * 1000)}`;
          if (seen.has(positionKey)) return;
          seen.add(positionKey);
          const horizontal = side.direction === 'north' || side.direction === 'south';
          const width = horizontal ? metrics.cell : metrics.sharedThickness;
          const depth = horizontal ? metrics.sharedThickness : metrics.cell;
          addSpace(location, rectangle(width, depth), dungeonMapTopologyColors.sharedEdge,
            showGrid ? 1 : 0, 0,
            undefined, undefined,
            segmentHitShape(metrics.cell, metrics.sharedThickness / 2 + hitPadding, horizontal));
        });
      });
      if (metrics.hasSharedLayer) nextView.sharedPoints.forEach((point) => {
        point.positions.forEach((position) => {
          addSpace({ mode: 'point', x: position.gridX, y: position.gridY, sharedPointId: point.id },
            rectangle(metrics.pointSize, metrics.pointSize), dungeonMapTopologyColors.point,
            showGrid ? 1 : 0, 0.015,
            undefined, undefined, new THREE.CircleGeometry(metrics.pointSize / 2 + hitPadding, 24));
        });
      });
      addSpace({ mode: 'map', x: 0, y: 0 }, rectangle(0.78, 0.78), '#214638', 1, -0.03);
      if (borderPositions.length > 0) {
        const borderShape = new THREE.BufferGeometry();
        borderShape.setAttribute('position', new THREE.Float32BufferAttribute(borderPositions, 3));
        const borderMaterial = new THREE.LineBasicMaterial({
          color: dungeonMapTopologyColors.outlineColor,
          transparent: true, opacity: dungeonMapTopologyColors.outlineOpacity, depthWrite: false,
        });
        topologyResources.push(borderShape, borderMaterial);
        topologyGroup.add(new THREE.LineSegments(borderShape, borderMaterial));
      }
    };

    let coverage: ReturnType<typeof mapCells>;
    type CoverMesh = THREE.Mesh<THREE.ShapeGeometry,THREE.MeshBasicMaterial>;
    const covers: CoverMesh[] = [], ghosts: CoverMesh[] = [];
    function removeCells(list: CoverMesh[]) {
      for (const mesh of list) {
        scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose();
      }
      list.length = 0;
    }
    function drawCells(inputs:SceneInputs, drag?:EntityPick, at?:DungeonMapSelection) {
      const list = drag ? ghosts : covers;
      removeCells(list);
      if (!inputs.view || !coverage) return;
      const metrics = dungeonMapSpaceMetrics(1,inputs.edgeThicknessRatio,inputs.sharedEdgeThicknessRatio);
      const rows = drag ? coverage.layout(drag.entityId,at) : coverage.entries;
      for (const entry of rows) {
        const instance = entities.get(visualKey(entry.id,{mode:'tile',...entry.source}));
        if (!instance) continue;
        const shape = new THREE.Shape(entry.outline.map(([x,y])=>new THREE.Vector2(x-.5,.5-y)));
        const color = drag ? entry.outside ? '#ff3535' : entry.conflict ? '#ff9e30' : '#53efba'
          : entry.trigger ? '#62cfff' : '#ff9665';
        const material = new THREE.MeshBasicMaterial({color, transparent:true, opacity:drag?.entityId ? .75 : .44,
          side:THREE.DoubleSide, depthWrite:false});
        const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape),material);
        const xy = tileXY(inputs.view,metrics,entry.x,entry.y);
        mesh.position.set(xy.x,xy.y,drag ? .09 : .04);
        mesh.userData.tint = color;
        if(!drag){mesh.material.colorWrite=inputs.showCollisions;mesh.renderOrder=3;mesh.material.depthTest=!inputs.showCollisions;}
        list.push(mesh);
        scene.add(mesh);
        if (!drag) {
          entityMeshes.push(mesh);
          picks.set(mesh,{...instance.pick,offset:entry.p});
        }
      }
    }
    function dropTarget(entity:EntityPick, space:DungeonMapSelection):DungeonMapSelection {
      if (!entity.offset || space.mode !== 'tile') return space;
      const grid = latestRef.current.document!.grid;
      const x = space.x - entity.offset.x, y = space.y - entity.offset.y;
      const tile = offsetTile(grid,space.y*grid.width+space.x,{x:-entity.offset.x,y:-entity.offset.y});
      return tile < 0 ? {mode:'tile',x,y} : {mode:'tile',x:tile%grid.width,y:Math.floor(tile/grid.width)};
    }
    const highlight = (inputs: SceneInputs) => {
      for (const mesh of covers) {
        const pick = picks.get(mesh);
        const selected = pick?.kind === 'entity' && pick.entityId === inputs.selectedEntityId;
        mesh.material.color.set(selected ? '#51f3dd' : mesh.userData.tint);
        mesh.material.opacity = selected ? .7 : .44;
      }
      entities.forEach(({ visual, pick }) => {
        const selected = pick.entityId === inputs.selectedEntityId;
        visual.surfaces.forEach((surface) => {
          surface.emissive.set(selected ? '#3ce8d2' : '#000000');
          surface.emissiveIntensity = selected ? 1.4 : 1;
        });
      });
      const selectedSpaces = new Set(inputs.selections.map(locationKey));
      spaceMaterials.forEach((materials, key) => materials.forEach((surface) => {
        const selected = selectedSpaces.has(key);
        surface.color.set(selected ? '#ffd166' : String(surface.userData.baseColor));
        const overlay = inputs.showScene && key.startsWith('tile:');
        const transparent=overlay || Number(surface.userData.baseOpacity)<1;
        if(surface.transparent!==transparent){surface.transparent=transparent;surface.needsUpdate=true}
        surface.opacity = selected && surface.userData.baseOpacity === 0
          ? 0.8 : Number(surface.userData.baseOpacity) * (overlay ? .14 : 1);
      }));
    };

    const sync = (inputs: SceneInputs) => {
      if (!inputs.view) return;
      const metrics = dungeonMapSpaceMetrics(1, inputs.edgeThicknessRatio, inputs.sharedEdgeThicknessRatio);
      const hitPadding = 5 / Math.max(8, inputs.cellSize);
      rebuildTopology(inputs.view, metrics, inputs.showGrid, inputs.showCoordinates, hitPadding);
      const collected = collectEntitySlots(inputs.view, inputs.document, inputs.map, inputs.entityTypeColors, metrics);
      idsByLocation = collected.idsByLocation;
      const desiredKeys = new Set(collected.slots.map((slot) => slot.key));
      const unused = [...entities.values()];
      const nextEntities = new Map<string, EntityInstance>();
      const binding=inputs.document?.components['scene-environment']?.[0];
      const sceneKey=inputs.showScene&&binding?.presetKey?JSON.stringify([binding,inputs.view.width,inputs.view.height,metrics.pitch,inputs.showLights]):'';
      if(sceneKey!==environmentKey){
        environmentKey=sceneKey;
        const version=++environmentVersion;
        environment?.dispose();environment=undefined;setError('');
        if(sceneKey&&binding){
          const layout=binding as unknown as DungeonMapTileLayoutSettings;
          const {width,height}=inputs.view;
          void import('../../../core/scene/sceneEnvironment.loader.ts').then(async mod=>{
            const data=await mod.loadSceneEnvironmentDeclarations();
            if(version!==environmentVersion)return;
            const preset=parseSceneEnvironmentPresetLibrary(data)[String(binding.presetKey)];
            if(!preset)throw Error('找不到场景预设 '+binding.presetKey);
            const [x,y,z]=resolveDungeonMapTileWorldLayout(layout,width,height,(width-1)/2,(height-1)/2).center;
            environment=previewVisuals({objects:visualDeclarations(preset)},layout.tileSpacing,metrics.pitch,invalidate,inputs.showLights);
            const scale=environment.root.scale;
            environment.root.position.set(-x*scale.x,z*scale.z,-.045+(layout.tileSize[1]/2-y)*scale.y);
            scene.add(environment.root);invalidate();
          }).catch(error=>{if(version===environmentVersion)setError(String(error))});
        }
      }
      const definitions=inputs.showVisuals&&inputs.document?readDungeonEntityVisuals(inputs.document).definitions:undefined;
      const spacing=inputs.document?.components['scene-environment']?.[0]?.tileSpacing;
      const step=Array.isArray(spacing)&&spacing.length===2&&spacing.every(n=>n>0)?spacing:[1,1];
      for(const [key,preview] of previews)if(!desiredKeys.has(key)){preview.dispose();previews.delete(key)}
      entityMeshes = [];
      collected.slots.forEach((slot) => {
        let instance = entities.get(slot.key);
        if (instance?.shapeKey !== slot.shapeKey) instance = undefined;
        if (!instance) instance = unused.find((candidate) => (
          candidate.pick.entityId === slot.entity.id
          && candidate.shapeKey === slot.shapeKey
          && !desiredKeys.has(candidate.key)
        ));
        if (instance) unused.splice(unused.indexOf(instance), 1);
        else {
          const visual = createDungeonMapEntityVisual(
            slot.label, slot.color, slot.location, metrics,
          );
          if (slot.entity.enabled === false) visual.surfaces.forEach((surface) => {
            surface.transparent = true;
            surface.opacity = 0.5;
          });
          const pick: EntityPick = {
            kind: 'entity', entityId: slot.entity.id,
            entityType: slot.entity.entityType, label: slot.label, location: slot.location,
          };
          visual.meshes.forEach((mesh) => picks.set(mesh, pick));
          scene.add(visual.group);
          instance = { key: slot.key, shapeKey: slot.shapeKey, visual, pick };
        }
        instance.key = slot.key;
        instance.pick.entityType = slot.entity.entityType;
        instance.pick.label = slot.label;
        instance.pick.location = slot.location;
        const position = instance.visual.group.position;
        if (position.x !== slot.x || position.y !== slot.y || position.z !== slot.z) {
          position.set(slot.x, slot.y, slot.z);
        }
        const def=definitions?.get(slot.entity.id);
        const signature=JSON.stringify([def,step,metrics.pitch,inputs.showLights]);
        let display=previews.get(slot.key);
        if(display && display.signature!==signature){display.dispose();previews.delete(slot.key);display=undefined}
        if(def && slot.location.mode==='tile'){
          if(!display){
            display={signature,...previewVisuals(def,step,metrics.pitch,invalidate,inputs.showLights)};
            previews.set(slot.key,display);scene.add(display.root);
          }
          const center=tileXY(inputs.view!,metrics,slot.location.x,slot.location.y);
          display.root.position.set(center.x,center.y,.06);
        }
        instance.visual.group.visible=!display||inputs.showAnchors;
        nextEntities.set(slot.key, instance);
        entityMeshes.push(...instance.visual.meshes);
      });
      unused.forEach((instance) => {
        scene.remove(instance.visual.group);
        instance.visual.dispose();
      });
      entities.clear();
      nextEntities.forEach((instance, key) => entities.set(key, instance));
      coverage = mapCells(inputs.document);
      drawCells(inputs);
      scene.updateMatrixWorld(true);
      highlight(inputs);
    };

    const raycaster = new THREE.Raycaster();
    raycaster.layers.enable(1);
    const pointer = new THREE.Vector2();
    const spacePriority: Record<DungeonMapSelection['mode'], number> = {
      point: 0, shared: 1, edge: 2, tile: 3, map: 4,
    };
    const pick = (event: PointerEvent, objects: THREE.Object3D[], mode?: DungeonMapSelectionMode): ScenePick | undefined => {
      const bounds = renderer.domElement.getBoundingClientRect();
      if (bounds.width === 0 || bounds.height === 0) return undefined;
      pointer.set(
        ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
        -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
      );
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(objects, false)
        .map((hit) => ({ result: picks.get(hit.object), distance: hit.distance }))
        .filter((hit): hit is { result: ScenePick; distance: number } => hit.result !== undefined)
        .filter(({ result }) => result.kind !== 'space' || !mode || mode === 'all' || result.location.mode === mode);
      if (objects === spaceMeshes) hits.sort((left, right) => (
        spacePriority[(left.result as SpacePick).location.mode]
        - spacePriority[(right.result as SpacePick).location.mode]
        || left.distance - right.distance
      ));
      return hits[0]?.result;
    };

    const guidePositions = new Float32Array(6);
    const guideGeometry = new THREE.BufferGeometry();
    guideGeometry.setAttribute('position', new THREE.BufferAttribute(guidePositions, 3));
    const guideMaterial = new THREE.LineBasicMaterial({
      color: '#ffe4a3', transparent: true, opacity: 0.9, depthTest: false,
    });
    const dropGuide = new THREE.Line(guideGeometry, guideMaterial);
    dropGuide.visible = false;
    dropGuide.renderOrder = 19;
    scene.add(dropGuide);
    let preview: DungeonMapEntityVisual | null = null;
    let previewShapeKey = '';
    const hidePreview = () => {
      removeCells(ghosts);
      if (preview) preview.group.visible = false;
      dropGuide.visible = false;
    };
    const showPreview = (entity: EntityPick, destination: DungeonMapSelection) => {
      if (locationKey(entity.location) === locationKey(destination)) {
        hidePreview();
        return;
      }
      const nextView = latestRef.current.view;
      if (!nextView) return;
      const metrics = dungeonMapSpaceMetrics(1, latestRef.current.edgeThicknessRatio, latestRef.current.sharedEdgeThicknessRatio);
      const color = latestRef.current.entityTypeColors[entity.entityType] ?? '#94a3b8';
      const shapeKey = `${destination.mode}|${destination.direction ?? ''}|${entity.label}|${color}|${metrics.edgeThickness}|${metrics.sharedThickness}`;
      if (!preview || previewShapeKey !== shapeKey) {
        if (preview) {
          scene.remove(preview.group);
          preview.dispose();
        }
        preview = createDungeonMapEntityVisual(
          entity.label, color, destination, metrics, true,
        );
        previewShapeKey = shapeKey;
        scene.add(preview.group);
      }
      if (coverage?.large.has(entity.entityId)) drawCells(latestRef.current, entity, destination);
      const ids = idsByLocation.get(locationKey(destination)) ?? [];
      const existingIndex = ids.indexOf(entity.entityId);
      const index = existingIndex >= 0 ? existingIndex : ids.filter((id) => id < entity.entityId).length;
      const xy = locationXY(nextView, metrics, destination);
      const z = DUNGEON_MAP_ENTITY_BASE_Z + index * DUNGEON_MAP_ENTITY_DEPTH_STEP;
      preview.group.position.set(xy.x - index * 0.035, xy.y + index * 0.035, z);
      preview.group.visible = true;
      guidePositions.set([
        preview.group.position.x, preview.group.position.y, z + 0.23,
        preview.group.position.x, preview.group.position.y, z + Math.max(1.2, span * 0.24),
      ]);
      guideGeometry.attributes.position.needsUpdate = true;
      guideGeometry.computeBoundingSphere();
      dropGuide.visible = true;
    };

    let dragging: { entity: EntityPick; startX: number; startY: number; moved: boolean } | null = null;
    const canvas = renderer.domElement;
    const pointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const entity = pick(event, entityMeshes);
      if (entity?.kind === 'entity') {
        dragging = { entity, startX: event.clientX, startY: event.clientY, moved: false };
        controls.enabled = false;
        canvas.setPointerCapture(event.pointerId);
        latestRef.current.onEntitySelect(entity.entityId, entity.location);
        event.preventDefault();
        return;
      }
      const mode = latestRef.current.selectionMode;
      if (mode === 'map') {
        latestRef.current.onSelectionsChange([{ mode: 'map', x: 0, y: 0 }]);
        return;
      }
      const space = pick(event, spaceMeshes, mode);
      latestRef.current.onSelectionsChange(space?.kind === 'space' ? [space.location] : []);
    };
    const pointerMove = (event: PointerEvent) => {
      if (dragging) {
        invalidate();
        dragging.moved ||= Math.hypot(event.clientX - dragging.startX, event.clientY - dragging.startY) > 4;
        const target = pick(event, spaceMeshes, coverage?.large.has(dragging.entity.entityId) ? 'tile' : undefined);
        if (dragging.moved && target?.kind === 'space') {
          const destination = dropTarget(dragging.entity,target.location);
          showPreview(dragging.entity, destination);
          const areas = coverage?.large.has(dragging.entity.entityId) && coverage.layout(dragging.entity.entityId,destination);
          if (areas && areas.some(c=>c.outside || c.conflict)) {
            setHover(areas.some(c=>c.outside) ? '占用范围越界，无法放置' : '阻挡格重叠，请检查堆叠与碰撞层');
            return;
          }
          setHover(locationKey(dragging.entity.location) === locationKey(target.location)
            ? '当前位置：松开后保持不变'
            : `${event.altKey ? '复制' : '移动'}到 ${target.location.mode} (${target.location.x}, ${target.location.y})`);
        } else {
          hidePreview();
          setHover(dragging.moved ? '未指向可放置的空间' : '');
        }
        return;
      }
      // OrbitControls owns pointer movement while rotating or panning.
      if (event.buttons !== 0) return;
      const entity = pick(event, entityMeshes);
      setHover(entity?.kind === 'entity' ? `${entity.label} · ${entity.entityType} · ${entity.entityId}` : '');
    };
    const finishDrag = (event: PointerEvent, cancelled: boolean) => {
      invalidate();
      const active = dragging;
      dragging = null;
      hidePreview();
      setHover('');
      controls.enabled = true;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      if (!active || cancelled || !active.moved) return;
      const destination = pick(event, spaceMeshes, coverage?.large.has(active.entity.entityId) ? 'tile' : undefined);
      if (destination?.kind !== 'space') return;
      const to = dropTarget(active.entity,destination.location);
      if (locationKey(active.entity.location) === locationKey(to)) return;
      if (coverage?.large.has(active.entity.entityId) && coverage.layout(active.entity.entityId,to).some(c=>c.outside)) return;
      latestRef.current.onEntityMove({
        entityId: active.entity.entityId,
        from: active.entity.location,
        to,
        copy: event.altKey,
      });
    };
    const pointerUp = (event: PointerEvent) => finishDrag(event, false);
    const pointerCancel = (event: PointerEvent) => finishDrag(event, true);
    canvas.addEventListener('pointerdown', pointerDown, { capture: true });
    canvas.addEventListener('pointermove', pointerMove);
    canvas.addEventListener('pointerup', pointerUp);
    canvas.addEventListener('pointercancel', pointerCancel);

    runtimeRef.current = { sync, highlight, reset, invalidate };
    sync(latestRef.current);
    invalidate();
    return () => {
      save();
      window.removeEventListener('pagehide', save);
      controls.removeEventListener('change', invalidate);
      cancelAnimationFrame(frame);
      canvas.removeEventListener('pointerdown', pointerDown, { capture: true });
      canvas.removeEventListener('pointermove', pointerMove);
      canvas.removeEventListener('pointerup', pointerUp);
      canvas.removeEventListener('pointercancel', pointerCancel);
      observer.disconnect();
      controls.dispose();
      environmentVersion++;environment?.dispose();
      previews.forEach(instance=>instance.dispose());
      entities.forEach((instance) => instance.visual.dispose());
      topologyResources.forEach((resource) => resource.dispose());
      removeCells(covers); removeCells(ghosts);
      preview?.dispose();
      guideGeometry.dispose();
      guideMaterial.dispose();
      renderer.dispose();
      canvas.remove();
      runtimeRef.current = null;
    };
  }, []);

  useEffect(() => {
    runtimeRef.current?.sync(latestRef.current);
    runtimeRef.current?.invalidate();
  }, [view,showScene,showLights,showVisuals, showCollisions,showAnchors, props.document, props.map, props.entityTypeColors, props.showGrid, props.showCoordinates, props.cellSize, props.edgeThicknessRatio, props.sharedEdgeThicknessRatio]);

  useEffect(() => {
    runtimeRef.current?.highlight(latestRef.current);
    runtimeRef.current?.invalidate();
  }, [props.selectedEntityId, props.selections]);



  return <div className="dungeon-map-3d" ref={hostRef}>
    <div className="dungeon-map-3d__help">左键拖动空白处旋转 · 右键平移 · 滚轮缩放 · 拖动实体移动 · Alt 拖动复制</div>
    {hover ? <div className="dungeon-map-3d__hover">{hover}</div> : null}
    {error ? <div className="dungeon-map-3d__error" role="alert">{error}</div> : null}
    <div className="map-visual-toggles">
      <label><input type="checkbox" checked={showScene} onChange={e=>toggleScene(e.target.checked)}/>场景环境</label>
      <label><input type="checkbox" checked={showLights} onChange={e=>toggleLights(e.target.checked)}/>灯光辅助</label>
      <label><input type="checkbox" checked={showVisuals} onChange={e=>toggleVisuals(e.target.checked)}/>实体视觉</label>
      <label><input type="checkbox" checked={showCollisions} onChange={e=>toggleCollisions(e.target.checked)}/>多格碰撞</label>
      <label><input type="checkbox" checked={showAnchors} onChange={e=>toggleAnchors(e.target.checked)}/>视觉锚点</label>
    </div>
    <button type="button" className="dungeon-map-3d__reset" onClick={() => runtimeRef.current?.reset()}>重置视角</button>
  </div>;
};
