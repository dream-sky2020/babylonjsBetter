import { useLayoutEffect, useRef, useState } from 'react';
import type { ViewportControls } from '@/core/ui/useDungeonViewport';
import type { DungeonMapDocumentV2 } from '@/core/map';
import type { DungeonMapEntityTypeColors } from '@/core/ui/dungeon-map-svg-tint';
import type {
  DungeonMapEntityMove,
  DungeonMapSelection,
  DungeonMapSelectionMode,
} from '@/core/ui/DungeonMapCanvas';
import type { createMapViewport } from './babylonMapViewport';

export type Props = {
  document: DungeonMapDocumentV2;
  active: boolean;
  flat: boolean;
  game: boolean;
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
const options = {
  markers: '实体标记',
  names: '名称',
  facing: '朝向',
  collision: '碰撞',
  triggers: '触发区',
  routes: '巡逻点',
  lights: '灯光辅助',
  environment: '场景环境',
  visuals: '实体视觉',
  stats: '统计',
};
const defaults = {
  markers: true,
  names: false,
  facing: true,
  collision: true,
  triggers: true,
  routes: true,
  lights: false,
  environment: true,
  visuals: true,
  stats: false,
};
export type Inputs = Props & typeof defaults;
export function DungeonMapCanvas3D(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null),
    overlay = useRef<HTMLCanvasElement>(null);
  const viewport = useRef<ReturnType<typeof createMapViewport> | null>(null);
  const [optionsByContent, setOptions] = useState({
    logic: defaults,
    game: { ...defaults, markers: false, collision: false, triggers: false, routes: false, facing: false },
  });
  const mode = props.game ? 'game' : 'logic';
  const [error, setError] = useState(''),
    [loading, setLoading] = useState(''),
    [cached, setCached] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const latest = useRef<Inputs>({ ...props, ...optionsByContent[mode] });
  useLayoutEffect(() => {
    latest.current = { ...props, ...optionsByContent[mode] };
    if (props.active && !initialized) setInitialized(true);
    viewport.current?.sync(latest.current);
  });
  useLayoutEffect(() => {
    if (!initialized) return;
    let alive = true;
    void import('./babylonMapViewport')
      .then(({ createMapViewport }) => {
        if (!alive) return;
        viewport.current = createMapViewport(canvas.current!, overlay.current!, latest.current, {
          setError,
          setLoading,
          setCached,
        });
        viewport.current.sync(latest.current);
      })
      .catch((e) => {
        if (alive) setError(String(e));
      });
    return () => {
      alive = false;
      viewport.current?.dispose();
      viewport.current = null;
    };
  }, [initialized]);
  return (
    <div className="dungeon-map-3d" hidden={!props.active}>
      <canvas
        ref={canvas}
        className="dungeon-map-3d__canvas"
        aria-label={props.game ? '完整场景' : '3D 逻辑地图'}
      />
      <canvas ref={overlay} className="map-gizmos" aria-hidden="true" />
      <div className="map-viewport-tools">
        <details>
          <summary>辅助显示</summary>
          <div>
            {(Object.keys(options) as (keyof typeof options)[])
              .filter((key) => props.game || !['environment', 'lights', 'visuals'].includes(key))
              .map((key) => (
                <label key={key}>
                  <input
                    type="checkbox"
                    checked={optionsByContent[mode][key]}
                    onChange={(e) =>
                      setOptions({
                        ...optionsByContent,
                        [mode]: { ...optionsByContent[mode], [key]: e.target.checked },
                      })
                    }
                  />
                  {options[key]}
                </label>
              ))}
          </div>
        </details>
        <button onClick={() => viewport.current?.reset()}>重置视角</button>
        {cached && !props.game && <button onClick={() => viewport.current?.release()}>释放场景</button>}
        {error && props.game && <button onClick={() => viewport.current?.retry()}>重新加载</button>}
      </div>
      {loading && (
        <div className="dungeon-map-3d__help" role="status">
          {loading}
        </div>
      )}
      {error && (
        <div className="dungeon-map-3d__error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
