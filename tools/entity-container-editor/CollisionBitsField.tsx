import names from '../../config/dungeonCollisionLayers.json';
import { ALL_COLLISION_LAYERS, DEFAULT_COLLISION_LAYER, PLAYER_COLLISION_LAYER } from '../../core/dungeon-spatial/dungeonCollisionFilter';

type Props = { label: string; mask: boolean; player: boolean; value: unknown; onChange(bits: number): void };

export function CollisionBitsField({ label, mask, player, value, onChange }: Props) {
  const bits = typeof value === 'number' ? value : mask ? ALL_COLLISION_LAYERS : player ? PLAYER_COLLISION_LAYER : DEFAULT_COLLISION_LAYER;
  const layers = Array.from({ length: 32 }, (_, i) => names[i] || `自定义 ${i + 1}`);
  const active = layers.filter((_, i) => bits & (1 << i));
  return <details>
    <summary>{label} · {active.length === 32 ? '全部' : active.length > 3 ? `已选 ${active.length} 层` : active.join('、') || '无'}</summary>
    <p>{mask ? '任一方的掩码包含对方所属层就会阻挡。双方都排除对方才能穿过。' : '选择此碰撞体所属的层，可多选。'}</p>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(110px,1fr))', gap: 4 }}>
      {layers.map((name, i) => <button key={i} type="button" aria-pressed={!!(bits & (1 << i))}
        style={{ textAlign: 'left', fontWeight: bits & (1 << i) ? 700 : 400 }}
        onClick={() => onChange((bits ^ (1 << i)) >>> 0)}>
        {bits & (1 << i) ? '☑' : '☐'} {i + 1} {name}
      </button>)}
    </div>
    <button type="button" onClick={() => onChange(ALL_COLLISION_LAYERS)}>全选</button>
    <button type="button" onClick={() => onChange(0)}>清空</button>
  </details>;
}
