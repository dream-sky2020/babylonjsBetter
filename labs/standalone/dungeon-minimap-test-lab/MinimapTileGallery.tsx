import { memo, useEffect, useRef, useState } from 'react';
import { DUNGEON_MINIMAP_ATLAS_EXTENTS, DUNGEON_MINIMAP_ATLAS_PATH, DUNGEON_MINIMAP_TILE_SIZE } from '@/core/dungeon-minimap/dungeonMinimap';
import { drawDungeonMinimapTiles } from '@/core/dungeon-minimap/drawDungeonMinimapTiles';
import { resolveAppAssetUrl } from '@/core/resources/appAssetUrl';
import { buildMinimapTileExamples, MINIMAP_EXAMPLE_SIZE } from './minimapTileExamples';

const examples = buildMinimapTileExamples();
const groupNames = ['独立格', '端点', '直线与转角', '三向连接', '四向连接'];
const groups = groupNames.map((name, count) => ({ name, examples: examples.filter(example => example.cardinalLabels.length === count) }));
const exampleSize = MINIMAP_EXAMPLE_SIZE;
const tileSize = DUNGEON_MINIMAP_TILE_SIZE;
const previewSize = exampleSize * tileSize;

function TilePreview({ blockedTiles, atlas }: { blockedTiles: number[]; atlas: HTMLImageElement | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!atlas) return;
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, previewSize, previewSize);
    drawDungeonMinimapTiles(ctx, atlas, { width: exampleSize, height: exampleSize, blockedTiles }, tileSize, 0, 0);
  }, [atlas, blockedTiles]);

  return <div className="tile-example-render">
    <canvas width={previewSize} height={previewSize} ref={canvas} aria-label="对应的 3×3 小地图渲染" role="img" />
    <span className="tile-example-center" aria-hidden="true" />
  </div>;
}

export const MinimapTileGallery = memo(function MinimapTileGallery({ onLoadExample }: { onLoadExample: (blockedTiles: number[]) => void }) {
  const [atlas, setAtlas] = useState<HTMLImageElement | null>(null);
  const [assetFailed, setAssetFailed] = useState(false);

  return <section id="minimap-tile-gallery" className="tile-gallery" aria-labelledby="minimap-gallery-title">
    <h2 id="minimap-gallery-title">小地图图块图鉴</h2>
    <p className="gallery-intro">遍历 256 种邻格占用，按中心格的切片组合去重，共 {examples.length} 种。金色代表障碍，描边标出中心格。</p>
    <p className="gallery-intro">切片以像素标注「图集左上角 · 宽×高 → 格内偏移」。载入示例会替换右侧棋盘。</p>
    <details className="gallery-atlas">
      <summary>查看原始图集 · {DUNGEON_MINIMAP_ATLAS_PATH}</summary>
      <img src={resolveAppAssetUrl(DUNGEON_MINIMAP_ATLAS_PATH)} alt="小地图原始像素图集"
        onLoad={event => {
          const image = event.currentTarget;
          if (image.naturalWidth < DUNGEON_MINIMAP_ATLAS_EXTENTS.width || image.naturalHeight < DUNGEON_MINIMAP_ATLAS_EXTENTS.height) {
            setAssetFailed(true);
            return;
          }
          setAtlas(image);
          setAssetFailed(false);
        }}
        onError={() => { setAtlas(null); setAssetFailed(true); }} />
    </details>
    {assetFailed && <p className="gallery-error" role="status">图集无法加载或尺寸不足，暂时无法显示渲染图块。</p>}
    {groups.map(group => <section className="tile-group" key={group.name}>
      <h3>{group.name} <span>{group.examples.length} 种</span></h3>
      <ul className="tile-examples">
        {group.examples.map(example => {
          const title = example.cardinalLabels.length ? `连接 ${example.cardinalLabels.join('、')}` : '四边均为空';
          return <li className="tile-example" key={example.blockedTiles.join(',')}>
            <h4>{title}</h4>
            <div className="tile-example-comparison">
              <div className="tile-example-occupancy" role="img" aria-label={`已占用邻格：${example.neighborLabels.join('、') || '无'}`}>
                {Array.from({ length: exampleSize * exampleSize }, (_cell, index) =>
                  <span key={index} data-blocked={example.blockedTiles.includes(index)} />)}
                <span className="tile-example-center" aria-hidden="true" />
              </div>
              <span aria-hidden="true">→</span>
              <TilePreview atlas={atlas} blockedTiles={example.blockedTiles} />
            </div>
            {example.clips.length > 0 ? <ul className="tile-example-clips" aria-label="中心格素材切片">
              {example.clips.map(clip => <li key={`${clip.sx},${clip.sy}`}>
                <code>({clip.sx}, {clip.sy}) · {clip.width}×{clip.height}</code>
                {(clip.x !== 0 || clip.y !== 0) && <code> → ({clip.x}, {clip.y})</code>}
              </li>)}
            </ul> : <p className="tile-example-clips">全包围，中心格透明</p>}
            <button type="button" onClick={() => onLoadExample(example.blockedTiles)}>载入棋盘</button>
          </li>;
        })}
      </ul>
    </section>)}
  </section>;
});
