import {TileField} from './TileField';
export {DungeonKnownServiceParameters,DungeonServiceIdField} from './ServiceParameters';
export {isKnownDungeonService} from './serviceCatalog';
import { useEffect, useState } from 'react';
import { DUNGEON_PLAYER_TARGET_ID, isDungeonActorStepDirection, type DungeonActorAction } from '@/core/dungeon-interaction/dungeonActorAction';
import { loadDungeonMapDocumentLibraryV2 } from '@/core/map/dungeonMapPresetRepository';
import type { DungeonMapDocumentLibraryV2 } from '@/core/map-document/dungeonMapDocument.codec';
import type { DungeonMapDocumentV2 } from '@/core/map-document/dungeonMapDocument.types';

const steps = {
  north: '北', east: '东', south: '南', west: '西',
  'north-east': '东北', 'south-east': '东南', 'south-west': '西南', 'north-west': '西北',
};

export function DungeonActorActionFields({ action, map, onChange }: {
  action: DungeonActorAction; map?: DungeonMapDocumentV2; onChange(value: DungeonActorAction): void;
}) {
  const actors = map?.entities.filter(entity => entity.entityType === 'dungeon-agent' && entity.enabled !== false);
  const target = action.targetEntityId || '';
  const missing = target && target !== DUNGEON_PLAYER_TARGET_ID && !actors?.some(actor => actor.id === target);
  return <>
    <label className="field"><span>目标角色</span>
      {map ? <select value={target} onChange={event => onChange({ ...action, targetEntityId: event.target.value })}>
        <option value="">选择角色</option>
        <option value={DUNGEON_PLAYER_TARGET_ID}>玩家</option>
        {actors?.map(actor => <option key={actor.id} value={actor.id}>{actor.name ? actor.name + ' · ' : ''}{actor.id}</option>)}
        {missing && <option value={target}>{target}（当前参考地图没有这个角色）</option>}
      </select> : <input value={target} placeholder="角色 ID（玩家为 $dungeon-player）"
        onChange={event => onChange({ ...action, targetEntityId: event.target.value })} />}
    </label>
    {!map && <button type="button" onClick={() => onChange({ ...action, targetEntityId: DUNGEON_PLAYER_TARGET_ID })}>选玩家</button>}
    {action.type === 'actor-teleport'
      ? <TileField value={action.tileId || ''} map={map} onChange={tileId => onChange({ ...action, tileId })} />
      : <label className="field"><span>移动方向</span>
        <select value={action.direction ?? ''} onChange={event => {
          const direction = event.target.value;
          if (isDungeonActorStepDirection(direction)) onChange({ ...action, direction });
        }}>
          {!action.direction && <option value="">选择方向</option>}
          {Object.entries(steps).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>}
  </>;
}

export function DialogueActionReferenceMap({ children }: { children(map?: DungeonMapDocumentV2): React.ReactNode }) {
  const [maps, setMaps] = useState<DungeonMapDocumentLibraryV2>({});
  const [key, setKey] = useState('');
  const [loadError, setLoadError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void loadDungeonMapDocumentLibraryV2().then(value => {
      if (!cancelled) setMaps(value);
    }).catch(() => { if (!cancelled) setLoadError(true); });
    return () => { cancelled = true; };
  }, []);
  return <>
    <label className="field"><span>参考地图（仅编辑时使用）</span>
      <select value={key} onChange={event => setKey(event.target.value)}>
        <option value="">不选择，手动填写 ID</option>
        {Object.entries(maps).map(([id, map]) => <option key={id} value={id}>{map.identity.name || id}</option>)}
      </select>
    </label>
    {loadError && <small>无法加载参考地图，可以手动填写 ID。</small>}
    {children(maps[key])}
  </>;
}
