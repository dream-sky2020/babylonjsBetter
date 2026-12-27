export const effectPlay = 'skill-effect.play';
export const effectStopGroup = 'skill-effect.stop-group';
export const isEffectAction = (id: unknown) => id === effectPlay || id === effectStopGroup;

export const validPreset = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(v);
export const validSpeed = (v: unknown): v is number => typeof v === 'number' && v > 0 && v <= 20;

export const effectNumbers = { speed: '倍速', x: 'X 偏移', y: 'Y 偏移', scale: '缩放倍数', rotation: '旋转 °', seed: '随机种子' };
export const effectFlags = { mirror: '镜像', muted: '静音', waitForCompletion: '等待播放结束' };

export function effectParameterType(name: string) {
  if (Object.hasOwn(effectNumbers, name)) return name === 'seed' ? 'integer' : 'number';
  if (Object.hasOwn(effectFlags, name)) return 'boolean';
  return 'string';
}

export function validateEffectAction(id: string, p: Readonly<Record<string, unknown>> = {}): string[] {
  const errors: string[] = [];
  if (id === effectStopGroup || p.group !== undefined) {
    if (typeof p.group !== 'string' || !p.group.trim()) errors.push('特效分组不能为空。');
  }
  if (id === effectPlay) {
    if (!validPreset(p.presetId)) errors.push('请选择有效的特效预设 ID。');
    if (p.inputs !== undefined && (!p.inputs || typeof p.inputs !== 'object' || Array.isArray(p.inputs))) errors.push('特效入参必须是 JSON 对象。');
    for (const [key, label] of Object.entries(effectNumbers)) {
      const v = p[key];
      if (v === undefined) continue;
      if (typeof v !== 'number' || !Number.isFinite(v) || (key === 'scale' && v <= 0)
        || (key === 'speed' && !validSpeed(v)) || (key === 'seed' && (!Number.isInteger(v) || v < 0 || v > 0xffffffff))) {
        errors.push('特效' + label + '无效。');
      }
    }
    for (const [key, label] of Object.entries(effectFlags)) {
      if (p[key] !== undefined && typeof p[key] !== 'boolean') errors.push(label + '必须是布尔值。');
    }
  }
  return errors;
}
