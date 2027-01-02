import { snapModelPosition } from './modelGrid.ts';
import type { SceneEnvironmentModel, SceneEnvironmentPreset } from '../scene/sceneEnvironment.types.ts';

export type EnvironmentField = { path: string; label: string; type: 'text' | 'number' | 'vector' | 'boolean' | 'select' | 'color' | 'json'; options?: readonly string[]; optional?: boolean; min?: number; integer?: boolean };
const field = (path: string, label: string, type: EnvironmentField['type'], optional = false, options?: readonly string[]): EnvironmentField => ({ path, label, type, optional, options });
const shadowFlags = [field('shadow.cast', '投射阴影', 'boolean', true), field('shadow.receive', '接收阴影', 'boolean', true)];
export function environmentTarget(preset: SceneEnvironmentPreset, id: string | null): Record<string, unknown> {
  if (!id || id === 'scene') return preset as unknown as Record<string, unknown>;
  const split = id.indexOf(':'); const kind = id.slice(0, split); const key = id.slice(split + 1);
  const list = kind === 'transform' ? preset.transformNodes ?? [] : kind === 'object' ? preset.objects : kind === 'model' ? preset.models : preset.lights;
  const target = list.find(item => item.id === key);
  if (!target) throw new Error(`找不到声明：${id}`);
  return target as unknown as Record<string, unknown>;
}
/** Explicit declaration schema. Never enumerate Babylon nodes or runtime properties. */
export function environmentFields(preset: SceneEnvironmentPreset, id: string | null, shadowKeys: readonly string[]): EnvironmentField[] {
  const target = environmentTarget(preset, id);
  const common = [field('name', '名称', 'text')];
  if (!id || id === 'scene') return [...common, field('clearColor', '背景颜色', 'color'), field('renderWarmup.enabled', '加载时预热全部场景', 'boolean', true)];
  common.push(field('enabled','启用','boolean',true));
  if (id.startsWith('transform:')) return [...common, field('role', '用途', 'select', true, ['empty', 'rig', 'socket']), field('position', '位置', 'vector'), field('rotation', '旋转（弧度）', 'vector', true), field('scaling', '缩放', 'vector', true)];
  if (id.startsWith('object:')) {
    const geometry = target.geometry as { primitive: string };
    const sizes = geometry.primitive === 'ground' ? ['width', 'height'] : geometry.primitive === 'sphere' ? ['diameter','segments'] : geometry.primitive === 'box' ? ['width', 'height', 'depth'] : ['height', 'diameterTop', 'diameterBottom', 'tessellation'];
    return [...common, field('position', '位置', 'vector'), field('rotation', '旋转（弧度）', 'vector', true), field('scaling', '缩放', 'vector', true), field('color', '颜色', 'color'),
      ...sizes.map(path => ({ ...field(`geometry.${path}`, ({ diameter:'直径',segments:'球体细分',width: '宽度', height: '高度 / 地面深度', depth: '深度', diameterTop: '顶部直径', diameterBottom: '底部直径', tessellation: '圆周细分' })[path] ?? path, 'number', (path === 'tessellation' || path === 'segments')), min: path === 'diameterTop' ? 0 : (path === 'tessellation' || path === 'segments') ? 3 : Number.MIN_VALUE, integer: (path === 'tessellation' || path === 'segments') })),
      field('material.mode','着色模式','select',true,['lit','unlit']),
      {...field('material.alpha','不透明度','number',true),min:0},
      field('material.emissiveColor','自发光颜色','color',true),
      field('material.backFaceCulling','背面剔除','boolean',true),
      ...(geometry.primitive==='ground'?[]:[field('material.texture','纹理','json',true)]), ...shadowFlags];
  }
  if (id.startsWith('model:')) return [...common, field('modelPath', '模型路径（GLB / GLTF）', 'text'), field('position', '位置', 'vector'), field('rotation', '旋转（弧度）', 'vector', true), field('scaling', '缩放', 'vector', true), { ...field('array.count', '阵列数量', 'vector', true), min: 1, integer: true },
    field('grid.step', '网格步长', 'vector', true), field('grid.origin', '网格原点', 'vector', true),
    field('uvTile.u', 'U 重复', 'number', true), field('uvTile.v', 'V 重复', 'number', true),
    field('array.mode', '铺设模式', 'select', true, ['wall', 'nine', 'slice']),
    field('array.fill', '切片填充', 'select', true, ['repeat', 'stretch']),
    ...Object.entries({left:'左边宽', right:'右边宽', near:'近边宽', far:'远边宽'}).map(([key,label]) =>
      ({ ...field('array.borders.' + key, label + ' (%)', 'number', true), min: Number.MIN_VALUE })),
    ...Object.entries({ left: '左端 / 左边', right: '右端 / 右边', near: '近边', far: '远边', nearLeft: '近左角', nearRight: '近右角', farLeft: '远左角', farRight: '远右角' })
      .map(([key, label]) => field('array.parts.' + key, label, 'text', true)),
    field('array.anchor', '阵列锚点', 'select', true, ['start', 'center', 'corner', 'bottom']),
    field('array.step', '手动步长', 'vector', true), field('array.gap', '额外间隙', 'vector', true),
    field('transparencyPolicy', '透明策略', 'select', true, ['source', 'depth-safe-cutout']), field('animation.name', '动画名称', 'text', true), field('animation.autoplay', '自动播放', 'boolean', true), field('animation.loop', '循环动画', 'boolean', true), ...shadowFlags];
  const light = target.light as { primitive: string };
  const fields = [...common, { ...field('intensity', '强度', 'number'), min: 0 }, field('color', '颜色', 'color')];
  if (light.primitive !== 'point') fields.push(field('light.direction', '方向', 'vector'));
  if (light.primitive === 'hemispheric') return [...fields, field('light.groundColor', '地面颜色', 'color')];
  fields.push(field('light.position', '位置', 'vector', light.primitive === 'directional'));
  if (light.primitive === 'point') fields.push({ ...field('light.range', '照明范围', 'number', true), min: Number.MIN_VALUE });
  fields.push(field('shadow.qualityPresetKey', '阴影预设（清空关闭阴影）', 'select', true, shadowKeys), field('shadow.qualityTier', '阴影档位', 'select', true, ['low', 'medium', 'high', 'ultra']), field('shadow.overrides', '阴影局部覆盖（JSON）', 'json', true));
  return fields;
}
export function fieldValue(target: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((value, key) => value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined, target);
}
export function formatField(value: unknown, type: EnvironmentField['type']) {
  return value === undefined ? '' : type === 'vector' || type === 'json' ? JSON.stringify(value) : String(value);
}
export type EnvironmentVectorChanges = Record<string, Partial<Record<0 | 1 | 2, string>>>;
export const isLayoutField = (field: EnvironmentField) => /^(array|grid|uvTile)\./.test(field.path);
function snapTarget(target: Record<string, unknown>, previous: Record<string, unknown>) {
  const before = previous as unknown as SceneEnvironmentPreset['models'][number];
  const model = target as unknown as SceneEnvironmentPreset['models'][number];
  if (model.grid?.step) model.position = snapModelPosition(model.position, model.grid,
    JSON.stringify(before.grid) === JSON.stringify(model.grid) ? before.position : undefined);
}
export function commonEnvironmentFields(preset: SceneEnvironmentPreset, ids: readonly string[], shadowKeys: readonly string[]): EnvironmentField[] {
  if (!ids.length) return [];
  const [first, ...rest] = ids.map(id => [...environmentFields(preset, id, shadowKeys), ...(id.startsWith('model:') ? [field('materialOverrides', '材质覆盖（按 glTF 索引，JSON）', 'json', true)] : [])]);
  return first.filter(field => field.path !== 'name' && !isLayoutField(field) && rest.every(fields => fields.some(candidate => candidate.path === field.path && candidate.type === field.type))).map(field => {
    const variants = [field, ...rest.map(fields => fields.find(candidate => candidate.path === field.path)!)];
    const minimums = variants.flatMap(candidate => candidate.min === undefined ? [] : [candidate.min]);
    return { ...field, optional: variants.every(candidate => candidate.optional), min: minimums.length ? Math.max(...minimums) : undefined,
      integer: variants.some(candidate => candidate.integer), options: field.options?.filter(option => variants.every(candidate => candidate.options?.includes(option))) };
  });
}
export function assign(target: Record<string, unknown>, path: string[], value: unknown) {
  const [key, ...tail] = path;
  if (!tail.length) { if (value === undefined) delete target[key]; else target[key] = value; return; }
  const child = (target[key] ?? {}) as Record<string, unknown>;
  assign(child, tail, value);
  if (Object.keys(child).length) target[key] = child; else delete target[key];
}
export function parseField(f: EnvironmentField, text: string): unknown {
  let value: unknown = text;
  if (!text) { if (!f.optional) throw new Error(`${f.label}不能为空`); value = undefined; }
  else if (f.type === 'number') {
    value = Number(text);
    if (!Number.isFinite(value) || (f.min !== undefined && Number(value) < f.min) || (f.integer && !Number.isInteger(value))) throw new Error(`${f.label}不是合法数值`);
  } else if (f.type === 'boolean') { if (!['true', 'false'].includes(text)) throw new Error(`${f.label}必须是布尔值`); value = text === 'true'; }
  else if (f.type === 'select') { if (!f.options?.includes(text)) throw new Error(`${f.label}选项无效`); }
  else if (f.type === 'color') {
    const alpha = f.path === 'clearColor';
    if (!(alpha ? /^#[0-9a-f]{6}([0-9a-f]{2})?$/i : /^#[0-9a-f]{6}$/i).test(text)) throw new Error(`${f.label}使用 ${alpha ? '#RRGGBB 或 #RRGGBBAA' : '#RRGGBB'}`);
  }
  else if (f.type === 'vector' || f.type === 'json') {
    try { value = JSON.parse(text); } catch { throw new Error(f.type === 'vector' ? `${f.label}的 X、Y、Z 都必须填写有限数字` : `${f.label}不是合法 JSON`); }
    if (f.type === 'vector' && (!Array.isArray(value) || value.length !== 3 || value.some(v => typeof v !== 'number' || !Number.isFinite(v)))) throw new Error(`${f.label}必须包含三个有限数字`);
  }
  return value;
}
export function applyEnvironmentFields(preset: SceneEnvironmentPreset, id: string | null, fields: EnvironmentField[], values: Record<string, string>): SceneEnvironmentPreset {
  const next = structuredClone(preset); const target = environmentTarget(next, id);
  for (const f of fields) {
    const text = values[f.path]?.trim() ?? '';
    assign(target, f.path.split('.'), parseField(f, text));
  }
  if (id?.startsWith('model:')) {
    const original = environmentTarget(preset, id);
    const array = target.array as SceneEnvironmentModel['array'];
    const previous = original.array as SceneEnvironmentModel['array'];
    if (array?.tail) {
      if (!array.count || array.mode !== previous?.mode || array.step || array.gap) delete array.tail;
      else {
        const tail = array.tail.map((n, i) => array.count[i] === previous?.count[i] ? n : 1);
        if (tail.every(n => n === 1)) delete array.tail;
        else array.tail = [tail[0], 1, tail[2]];
      }
      if (!Object.keys(array).length) delete target.array;
    }
    snapTarget(target, original);
  }
  if (id?.startsWith('light:') && !values['shadow.qualityPresetKey']) delete target.shadow;
  return next;
}
export function applyEnvironmentBatchFields(preset: SceneEnvironmentPreset, ids: readonly string[], scalarChanges: Readonly<Record<string, string>>, vectorChanges: Readonly<EnvironmentVectorChanges>, shadowKeys: readonly string[]): SceneEnvironmentPreset {
  const fields = commonEnvironmentFields(preset, ids, shadowKeys);
  const byPath = new Map(fields.map(field => [field.path, field]));
  if (![...Object.keys(scalarChanges), ...Object.keys(vectorChanges)].every(path => byPath.has(path))) throw new Error('批量字段不属于所有选中对象');
  const next = structuredClone(preset);
  for (const id of ids) {
    const target = environmentTarget(next, id);
    for (const [path, text] of Object.entries(scalarChanges)) assign(target, path.split('.'), parseField(byPath.get(path)!, text.trim()));
    for (const [path, axes] of Object.entries(vectorChanges)) {
      const old = fieldValue(target, path);
      const vector = Array.isArray(old) ? [...old] : path === 'scaling' ? [1, 1, 1] : [0, 0, 0];
      for (const [axis, text] of Object.entries(axes)) {
        if (!text.trim()) throw new Error(`${byPath.get(path)!.label}的 X、Y、Z 必须填写有限数字`);
        vector[Number(axis)] = Number(text);
      }
      assign(target, path.split('.'), parseField(byPath.get(path)!, JSON.stringify(vector)));
    }
    if (id.startsWith('model:') && vectorChanges.position) snapTarget(target, environmentTarget(preset, id));
    if (Object.hasOwn(scalarChanges, 'shadow.qualityPresetKey') && !scalarChanges['shadow.qualityPresetKey']) delete target.shadow;
  }
  return next;
}
