import { useId, useState } from 'react';
import { MODEL_TEXTURE_SLOTS, type ModelMaterialBindings } from '../model/material/modelMaterialBindings.ts';
type Slot = { gltfMaterialIndex: number; name: string; textures: Record<string, string | null> };
export function ModelBindings({
  initial,
  materials,
  disabled,
  advanced,
  setAdvanced,
}: {
  initial?: ModelMaterialBindings;
  materials?: Slot[];
  disabled?: boolean;
  advanced: string;
  setAdvanced(s: string): void;
}) {
  const [index, setIndex] = useState(0);
  const slots: Slot[] = materials?.length ? materials : [{ gltfMaterialIndex: index, name: '材质', textures: {} }];
  const listId = useId();
  const [texturePaths, setPaths] = useState<string[]>([]);
  const [bindings, setBindings] = useState<ModelMaterialBindings>(() => structuredClone(initial ?? []));
  const set = (next: ModelMaterialBindings) => {
    setBindings(next);
    setAdvanced(JSON.stringify(next, null, 2));
  };
  const edit = (index: number, slot: (typeof MODEL_TEXTURE_SLOTS)[number], path: string) => {
    const next = structuredClone(bindings);
    let b = next.find((b) => b.selector.gltfMaterialIndex === index);
    if (!b) {
      b = { selector: { gltfMaterialIndex: index }, textures: {} };
      next.push(b);
    }
    b.textures ??= {};
    if (!path) delete b.textures[slot];
    else if (path === '__remove__') b.textures[slot] = null;
    else b.textures[slot] = { ...b.textures[slot], path };
    set(next);
  };
  return (
    <>
      <fieldset
        disabled={disabled}
        className="environment-fields"
        onFocus={() => {
          if (!texturePaths.length)
            void import('../resources/resourceManifest.ts').then((m) =>
              setPaths(m.readBundledResourceAssetPaths().filter((p) => /\.(png|jpe?g|webp)$/i.test(p))),
            );
        }}
      >
        {!materials?.length && (
          <label>
            材质索引
            <input
              type="number"
              min="0"
              step="1"
              value={index}
              onChange={(e) => setIndex(Math.max(0, Math.floor(Number(e.target.value))))}
            />
          </label>
        )}
        <datalist id={listId}>
          {texturePaths.map((path) => (
            <option key={path} value={path} />
          ))}
        </datalist>
        {slots.map((material) => (
          <div key={material.gltfMaterialIndex}>
            <b>
              #{material.gltfMaterialIndex} · {material.name}
            </b>
            {MODEL_TEXTURE_SLOTS.map((slot) => {
              const value = bindings.find((b) => b.selector.gltfMaterialIndex === material.gltfMaterialIndex)
                ?.textures?.[slot];
              return (
                <label key={slot}>
                  <span>{slot}</span>
                  <input
                    list={listId}
                    aria-label={`材质 ${material.gltfMaterialIndex} ${slot}`}
                    placeholder={material.textures[slot] ?? '继承（无贴图）'}
                    value={value?.path ?? ''}
                    onChange={(e) => edit(material.gltfMaterialIndex, slot, e.target.value)}
                  />
                  <small>{value === null ? '显式移除' : value ? '实例覆盖' : '继承模型'}</small>
                  <button type="button" onClick={() => edit(material.gltfMaterialIndex, slot, '')}>
                    恢复继承
                  </button>
                  <button type="button" onClick={() => edit(material.gltfMaterialIndex, slot, '__remove__')}>
                    移除贴图
                  </button>
                </label>
              );
            })}
          </div>
        ))}
        <details>
          <summary>UV、采样、透明参数（JSON）</summary>
          <textarea
            aria-label="材质覆盖 JSON"
            rows={10}
            value={advanced}
            onChange={(e) => setAdvanced(e.target.value)}
          />
          <p>
            uvSet 0–5；offset/scale 为二元数组；rotation 为弧度；wrapU/V：0 裁切、1 重复、2 镜像；alphaMode：OPAQUE
            / MASK / BLEND。
          </p>
        </details>
        <button type="button" onClick={() => set([])}>
          全部恢复继承
        </button>
      </fieldset>
    </>
  );
}
