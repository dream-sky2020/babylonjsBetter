export const pushModes = {
  step: '分段推动',
  sync: '同步推动',
  continuous: '持续推动',
  impulse: '冲击推动',
  inertia: '惯性推动',
};
export const responseModes = { inherit: '继承发起者', ...pushModes };
export const pushCurves = { linear: '匀速', easeIn: '逐渐加速', easeOut: '逐渐减速', easeInOut: '先加速再减速' };
export type PushMode = keyof typeof pushModes;
export const motionNumbers = {
  pushSpeed: { label: '推动速度倍率', min: 0.05, max: 20, step: 0.05 },
  pushContactSpeed: { label: '接近速度倍率', min: 0.05, max: 20, step: 0.05 },
  pushReleaseSpeed: { label: '分离与归位速度倍率', min: 0.05, max: 20, step: 0.05 },
  pushSlideTiles: { label: '惯性总格数（含首格）', min: 1, max: 32, step: 1 },
  pushDeceleration: { label: '每格减速比例', min: 0, max: 0.9, step: 0.05 },
  pushApproachDistance: { label: '接近上限（格）', min: 0, max: 1, step: 0.05 },
  pushPause: { label: '接触停顿（秒）', min: 0, max: 10, step: 0.05 },
  pushFollowDelay: { label: '跟进延迟（秒）', min: 0, max: 10, step: 0.05 },
  pushTargetSpeed: { label: '脱离后速度倍率', min: 0.05, max: 20, step: 0.05 },
  pushMinSpeed: { label: '最低速度比例', min: 0.01, max: 1, step: 0.05 },
};
export const motionFlags = { pushFollow: '推动者跟进', pushKeepContact: '跨格保持接触', pushGlide: '惯性滑行' };
export const motionKeys = Object.keys(motionNumbers) as (keyof typeof motionNumbers)[];
export const flagKeys = Object.keys(motionFlags) as (keyof typeof motionFlags)[];
export type PushParameters = Record<keyof typeof motionNumbers, number> &
  Record<keyof typeof motionFlags, boolean> & { pushCurve: keyof typeof pushCurves };
export type PushMotion = Partial<PushParameters> & {
  pushMode?: PushMode;
  receivedPushMode?: PushMode | 'inherit';
};
export const parameterKeys: (keyof PushParameters)[] = [...motionKeys, ...flagKeys, 'pushCurve'];
export const motionPaths = new Set<string>(['pushMode', 'receivedPushMode', ...parameterKeys]);
const defaults: PushParameters = {
  pushFollow: true,
  pushKeepContact: false,
  pushGlide: false,
  pushApproachDistance: 1,
  pushPause: 0,
  pushFollowDelay: 0,
  pushSpeed: 1,
  pushContactSpeed: 1,
  pushReleaseSpeed: 1,
  pushTargetSpeed: 1,
  pushSlideTiles: 3,
  pushDeceleration: 0.3,
  pushMinSpeed: 0.15,
  pushCurve: 'linear',
};
const launch = { ...defaults, pushFollow: false, pushTargetSpeed: 2.5 };
export const pushPresets: Readonly<Record<PushMode, Readonly<PushParameters>>> = {
  step: defaults,
  sync: { ...defaults, pushApproachDistance: 0 },
  continuous: { ...defaults, pushKeepContact: true },
  impulse: launch,
  inertia: { ...launch, pushGlide: true },
};
export function resolveParameters(preset: PushMode, values: PushMotion): PushParameters {
  const params = { ...pushPresets[preset] };
  for (const k of parameterKeys) if (values[k] !== undefined) Object.assign(params, { [k]: values[k] });
  return params;
}
export const motionFields = [
  {
    path: 'pushMode',
    label: '发起推动预设',
    control: 'select' as const,
    options: Object.entries(pushModes).map(([value, label]) => ({ value, label })),
  },
  ...motionKeys.map((path) => ({ path, control: 'number' as const, optional: true, ...motionNumbers[path] })),
  ...flagKeys.map((path) => ({ path, control: 'checkbox' as const, optional: true, label: motionFlags[path] })),
  {
    path: 'pushCurve',
    label: '推动曲线',
    control: 'select' as const,
    optional: true,
    options: Object.entries(pushCurves).map(([value, label]) => ({ value, label })),
  },
];
export function validateMotion(p: PushMotion) {
  const errors: string[] = [];
  if (p.pushMode !== undefined && (typeof p.pushMode !== 'string' || !Object.hasOwn(pushModes, p.pushMode)))
    errors.push('发起推动的运动模式无效。');
  if (
    p.receivedPushMode !== undefined &&
    (typeof p.receivedPushMode !== 'string' || !Object.hasOwn(responseModes, p.receivedPushMode))
  )
    errors.push('被推动的运动模式无效。');
  if (p.pushCurve !== undefined && (typeof p.pushCurve !== 'string' || !Object.hasOwn(pushCurves, p.pushCurve)))
    errors.push('推动曲线无效。');
  for (const key of flagKeys)
    if (p[key] !== undefined && typeof p[key] !== 'boolean') errors.push(motionFlags[key] + ' 必须是布尔值。');
  for (const key of motionKeys) {
    const v = p[key],
      { min, max, label } = motionNumbers[key];
    if (
      v !== undefined &&
      (!Number.isFinite(v) || v < min || v > max || (key === 'pushSlideTiles' && !Number.isInteger(v)))
    )
      errors.push(label + ' 无效，范围 ' + min + ' 到 ' + max + '。');
  }
  return errors;
}
export function readMotion(source: PushMotion | undefined, agent = true): PushMotion {
  const result: PushMotion = {};
  if (!source) return result;
  if (source.pushMode !== undefined) result.pushMode = source.pushMode;
  if (agent && source.receivedPushMode !== undefined) result.receivedPushMode = source.receivedPushMode;
  for (const key of parameterKeys) if (source[key] !== undefined) Object.assign(result, { [key]: source[key] });
  return result;
}
