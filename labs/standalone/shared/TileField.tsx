import { useState } from 'react';
import type { DungeonMapDocumentV2 } from '@/core/map-document/dungeonMapDocument.types';
export function TileField({
  value,
  map,
  onChange,
}: {
  value: string;
  map?: DungeonMapDocumentV2;
  onChange(value: string): void;
}) {
  const [open, setOpen] = useState(false);
  const index = map?.grid.tileIds.indexOf(value) ?? -1;
  return (
    <div>
      <label className="field">
        <span>落点格 ID</span>
        <input value={value} onChange={(event) => onChange(event.target.value)} />
      </label>
      {map ? (
        <>
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
            {index < 0
              ? '在地图格阵中选择'
              : '修改落点 (' + (index % map.grid.width) + ', ' + Math.floor(index / map.grid.width) + ')'}
          </button>
          {open && (
            <div
              aria-label="落点格阵"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(' + map.grid.width + ', 3.4em)',
                overflow: 'auto',
                maxHeight: '15rem',
                marginBlock: '0.5rem',
              }}
            >
              {map.grid.tileIds.map((id, ordinal) => {
                const coordinates = (ordinal % map.grid.width) + ',' + Math.floor(ordinal / map.grid.width);
                return (
                  <button
                    type="button"
                    key={id}
                    title={id}
                    aria-label={'格子 ' + coordinates}
                    aria-pressed={id === value}
                    onClick={() => {
                      onChange(id);
                      setOpen(false);
                    }}
                  >
                    {coordinates}
                  </button>
                );
              })}
            </div>
          )}
          {value && index < 0 ? <small>当前参考地图没有这个格子。</small> : null}
        </>
      ) : null}
    </div>
  );
}
