import './groundInspector.css';
import { useEffect, useRef, useState } from 'react';
import { groundSamplingModes, type GroundTexture, type SceneEnvironmentInstance, type SceneEnvironmentPreset } from '../scene/sceneEnvironment.types';
import { prepareGroundImage, syncGroundObject } from '../scene/groundMaterial';
import { editGround, readGround, type GroundFields } from './groundFields';

type Props = {
  id: string;
  preset: SceneEnvironmentPreset;
  instance: SceneEnvironmentInstance;
  disabled?: boolean;
  write(next: SceneEnvironmentPreset): void;
};
const modes = { nearest: '最近邻', bilinear: '双线性', trilinear: '三线性',
  'prescaled-2x': '最近邻预放大 2×', 'prescaled-4x': '最近邻预放大 4×', 'prescaled-8x': '最近邻预放大 8×' };

export function GroundInspector(props: Props) {
  const fields = readGround(props.preset, props.id);
  return <GroundForm key={JSON.stringify([props.preset.presetKey, props.id, fields])} {...props} />;
}

function GroundForm({ preset, instance, id, disabled, write }: Props) {
  const initial = readGround(preset, id);
  const texture = initial.tiledTexture;
  const [path, setPath] = useState(texture?.path ?? '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const token = useRef(0);
  const object = preset.objects.find(item => 'object:' + item.id === id)!;
  const previewing = useRef(false);
  const blocked = useRef(disabled);
  useEffect(() => { blocked.current = disabled; }, [disabled]);
  useEffect(() => () => {
    token.current++;
    if (previewing.current && !instance.root.isDisposed()) syncGroundObject(instance, object);
  }, [instance, object]);

  function apply(fields: GroundFields) {
    if (blocked.current || instance.root.isDisposed()) return;
    try {
      const next = editGround(preset, id, fields);
      write(next);
      previewing.current = false;
      setError('');
    } catch (reason) {
      syncGroundObject(instance, object);
      setError(String(reason));
    }
  }
  function change(patch: Partial<GroundTexture>) {
    if (texture) apply({ ...initial, tiledTexture: { ...texture, ...patch } });
  }
  async function load(settings: GroundTexture) {
    const generation = ++token.current;
    setLoading(true);
    try {
      await prepareGroundImage(settings, instance.root.getScene().getEngine().getCaps().maxTextureSize);
      if (generation === token.current) apply({ ...initial, tiledTexture: settings });
    } catch (reason) {
      if (generation === token.current) setError('无法加载纹理，保留原材质。' + String(reason));
    } finally {
      if (generation === token.current) setLoading(false);
    }
  }
  function number(key: 'tileSize' | 'tileDepth' | 'offsetU' | 'offsetV' | 'rotationDeg', label: string, value: number) {
    const size = key === 'tileSize' || key === 'tileDepth';
    return <label>{label}<input type="number" aria-label={label} defaultValue={value} min={size ? 0 : undefined}
      step={size ? 0.1 : key === 'rotationDeg' ? 1 : 0.01} onChange={event => {
        const n = event.currentTarget.valueAsNumber;
        if (!texture || !Number.isFinite(n) || (size && n <= 0) || object.geometry.primitive !== 'ground') return;
        previewing.current = true;
        syncGroundObject(instance, { ...object, geometry: { ...object.geometry, tiledTexture: { ...texture, [key]: n } } });
      }} onBlur={event => {
        const n = event.currentTarget.valueAsNumber;
        if (!Number.isFinite(n) || (size && n <= 0)) {
          event.currentTarget.value = String(value);
          syncGroundObject(instance, object);
          setError(size ? '重复尺寸必须大于零' : '请输入有限数字');
        } else if (n !== value) change({ [key]: n });
        else previewing.current = false;
      }} onKeyDown={event => {
        if (event.key === 'Escape') { event.currentTarget.value = String(value); syncGroundObject(instance, object); }
        if (['Enter', 'Escape'].includes(event.key)) { event.preventDefault(); event.currentTarget.blur(); }
      }} /></label>;
  }
  return <fieldset className="ground-inspector" disabled={disabled || loading}>
    <legend>地板材质与平铺</legend>
    <label>基础颜色<input type="color" aria-label="地板基础颜色" value={initial.color}
      onChange={e => apply({ ...initial, color: e.target.value })} /></label>
    <label>颜色值<input type="text" aria-label="地板颜色值" defaultValue={initial.color}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
      onBlur={e => {
        const color = e.target.value.trim();
        if (color !== initial.color) apply({ ...initial, color });
        e.currentTarget.value = initial.color;
      }} /></label>
    <label>纹理路径<input type="text" aria-label="地板纹理路径" value={path} placeholder="resources/…png"
      onChange={e => setPath(e.target.value)} /></label>
    <div>
      <button type="button" disabled={!path.trim()} onClick={() => void load({ tileSize: 1, ...texture, path: path.trim() })}>{loading ? '加载中…' : '应用纹理'}</button>
      {texture && <button type="button" onClick={() => apply({ color: initial.color })}>移除纹理</button>}
    </div>
    {texture && <>
      <small>重复尺寸使用地板局部单位。偏移 1 等于一张贴图。</small>
      {number('tileSize', '重复宽度', texture.tileSize)}
      <label>锁定正方形<input type="checkbox" checked={texture.tileDepth === undefined}
        onChange={e => change({ tileDepth: e.target.checked ? undefined : texture.tileSize })} /></label>
      {texture.tileDepth !== undefined && number('tileDepth', '重复深度', texture.tileDepth)}
      {number('offsetU', 'U 偏移', texture.offsetU ?? 0)}
      {number('offsetV', 'V 偏移', texture.offsetV ?? 0)}
      {number('rotationDeg', '纹理旋转（度）', texture.rotationDeg ?? 0)}
      <label>平铺模式<select value={texture.wrap ?? 'repeat'} onChange={e => change({ wrap: e.target.value as GroundTexture['wrap'] })}>
        <option value="repeat">重复</option><option value="mirror">镜像重复</option><option value="clamp">边缘延展</option>
      </select></label>
      <label>纹理采样<select aria-label="地板纹理采样" value={texture.sampling ?? 'nearest'} onChange={e => {
        const sampling = e.target.value as GroundTexture['sampling'];
        if (sampling?.startsWith('prescaled-')) void load({ ...texture, sampling });
        else change({ sampling });
      }}>{groundSamplingModes.map(mode => <option key={mode} value={mode}>{modes[mode]}</option>)}</select></label>
      <label>Mipmap<input type="checkbox" checked={texture.mipmaps ?? true} onChange={e => change({ mipmaps: e.target.checked })} /></label>
      <button type="button" onClick={() => change({ offsetU: undefined, offsetV: undefined, rotationDeg: undefined })}>重置偏移和旋转</button>
      <small>输入时预览，回车或失焦写入草稿。保存场景后生效于文件。</small>
    </>}
    {error && <div role="alert">{error}</div>}
  </fieldset>;
}
