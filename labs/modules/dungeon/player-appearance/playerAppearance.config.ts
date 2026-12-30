export const moduleId = 'player-appearance';
export const defaultAnimationSpeeds = { 'idle-fps': 6, 'walk-fps': 16, 'run-fps': 16 };
export const oddRunRows = [0, 2, 4, 6];
export const evenRunRows = [1, 3, 5, 7];
export const runFramePatterns = {
  odd: { label: '奇数帧', rows: oddRunRows },
  even: { label: '偶数帧', rows: evenRunRows },
  alternating: { label: '交叉播放', rows: [...oddRunRows, ...evenRunRows] },
};
export type RunFramePattern = keyof typeof runFramePatterns;
export const defaultRunPreview = { 'preview-run': false, 'run-frame-parity': 'odd' as RunFramePattern };
export const isRunFramePattern = (value: unknown): value is RunFramePattern =>
  typeof value === 'string' && Object.hasOwn(runFramePatterns, value);
export const minAnimationFps = 0.1;
export const maxAnimationFps = 120;
export const isAnimationFps = (value: unknown): value is number =>
  typeof value === 'number' && value >= minAnimationFps && value <= maxAnimationFps;
export const animationSpeedFields = [
  { key: 'idle-fps', label: '待机动画速度（帧/秒）' },
  { key: 'walk-fps', label: '步行动画速度（帧/秒）' },
  { key: 'run-fps', label: '跑步动画速度（帧/秒）' },
] as const;
export const defaultBlinkRange = { 'blink-min-cycles': 3, 'blink-max-cycles': 4 };
export const isIdleCycleCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
export type ComparisonLayout = 'rows' | 'left-rows' | 'crosses';
export const isComparisonLayout = (value: unknown): value is ComparisonLayout =>
  value === 'rows' || value === 'left-rows' || value === 'crosses';
export const defaultSampling = 'trilinear';
export const prescaleFactors = {
  'prescaled-2x': 2,
  'prescaled-4x': 4,
  'prescaled-8x': 8,
  'prescaled-16x': 16,
} as const;
export type TextureSampling = typeof defaultSampling | keyof typeof prescaleFactors;
export const maxOffsetPercent = 50;
export const centeredOffsets = { 'foot-offset-x': 0, 'foot-offset-z': 0 };
export type PlayerAppearanceConfig = typeof centeredOffsets & typeof defaultBlinkRange & typeof defaultAnimationSpeeds & typeof defaultRunPreview & {
  'world-height': number | null;
  'texture-sampling': TextureSampling;
  'debug-directions': boolean;
  'debug-compare-atlases': boolean;
  'comparison-layout': ComparisonLayout;
};
export const isTextureSampling = (value: unknown): value is TextureSampling =>
  value === defaultSampling || (typeof value === 'string' && Object.hasOwn(prescaleFactors, value));
export const offsetField = {
  defaultValue: 0,
  valid: (value: unknown) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= maxOffsetPercent,
};
export const offsetAxes = [
  { key: 'foot-offset-x', label: '东西偏移（东为正）' },
  { key: 'foot-offset-z', label: '南北偏移（南为正）' },
] as const;
