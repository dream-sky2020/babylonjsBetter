import { createRenderFrame } from '../../../../core/skill-effect/renderDiagnostics.js';
import { EffectGpuTimer } from './skillEffect.gpu.ts';
import { derive } from '../../../../core/random/random.js';
import type { SkillEffectRequest, SkillEffectInstance } from './skillEffect.service.ts';

export type StressSettings = {
  count: number; interval: number; seconds: number; renderWidth?: number; renderHeight?: number;
  area: 'viewport' | 'stage' | 'point'; width: number; height: number;
  minScale: number; maxScale: number; rotate: boolean; mirror: boolean; muted: boolean;
};

export function stressRequest(base: SkillEffectRequest, settings: StressSettings, index: number): SkillEffectRequest {
  const seed = derive(base.seed ?? 1, index);
  const random = (key: number) => derive(seed, key) / 4294967296;
  const fixed = settings.area === 'point';
  return {
    ...base, seed, muted: settings.muted,
    x: fixed ? base.x : (random(0) - .5) * settings.width,
    y: fixed ? base.y : (random(1) - .5) * settings.height,
    scale: (settings.minScale + random(2) * (settings.maxScale - settings.minScale)) / 100,
    rotation: settings.rotate ? random(3) * 360 : base.rotation,
    mirror: settings.mirror ? random(4) < .5 : base.mirror,
  };
}

function validate(settings: StressSettings) {
  const integer = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
  if (!integer(settings.count, 1, 256) || !integer(settings.interval, 16, 60000) ||
      !integer(settings.seconds, 1, 300)) throw Error('每批 1–256 个，间隔 16–60000 ms，时长 1–300 秒。');
  if (!integer(settings.minScale, 1, 2000) || !integer(settings.maxScale, settings.minScale, 2000))
    throw Error('缩放范围需为 1–2000%，上限不能小于下限。');
  if (![settings.width, settings.height].every(v => Number.isFinite(v) && v > 0)) throw Error('画面尚未就绪。');
}

class Timings {
  private samples = new Float64Array(1024);
  count = 0;
  total = 0;
  max = 0;
  add(ms: number) {
    this.samples[this.count++ % this.samples.length] = ms;
    this.total += ms;
    this.max = Math.max(ms, this.max);
  }
  recentMean() {
    const n = Math.min(60, this.count);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += this.samples[(this.count - 1 - i) % this.samples.length];
    return n ? sum / n : 0;
  }
  summary() {
    const values = this.samples.slice(0, Math.min(this.count, this.samples.length)).sort();
    return { mean: this.total / (this.count || 1), p95: values[Math.ceil(values.length * .95) - 1] ?? 0, max: this.max };
  }
}

export type RenderFrame = ReturnType<typeof createRenderFrame>;
const counters = ['active', 'skipped', 'submitted', 'prewarm', 'expired', 'idleInstances', 'calls', 'saves', 'wipes',
  'mirrorHits', 'stateReads', 'mirrorChecks', 'mirrorResyncs', 'mirrorMismatches', 'mirrorFallbacks'] as const;
const durations = ['saveMs', 'restoreMs', 'wipeMs', 'drawMs'] as const;
class RenderMetrics {
  private current = createRenderFrame();
  private total = createRenderFrame();
  private peak = createRenderFrame();
  private time = { saveMs: new Timings(), restoreMs: new Timings(), wipeMs: new Timings(), drawMs: new Timings() };
  private frames = 0;
  private empty = 0;
  begin() {
    for (const key of counters) this.current[key] = 0;
    for (const key of durations) this.current[key] = 0;
    // Empty frames never consume a verification slot. Count unified passes only.
    this.current.verifyMirror = this.total.saves % 120 === 0;
    return this.current;
  }
  end() {
    this.current.active = this.current.submitted;
    this.current.skipped = this.current.prewarm + this.current.expired;
    this.frames++;
    if (!this.current.submitted) this.empty++;
    for (const key of counters) {
      this.total[key] += this.current[key];
      this.peak[key] = Math.max(this.peak[key], this.current[key]);
    }
    for (const key of durations) this.time[key].add(this.current[key]);
  }
  snapshot() {
    if (!this.frames) return null;
    const count = (key: typeof counters[number]) => ({
      last: this.current[key], mean: this.total[key] / this.frames, max: this.peak[key], total: this.total[key],
    });
    return {
      frames: this.frames, empty: this.empty, legacy: this.current.legacy,
      mirror: {
        path: this.current.statePath, lastMismatch: this.current.lastMismatch,
        hits: this.total.mirrorHits, queries: this.total.stateReads, checks: this.total.mirrorChecks,
        resyncs: this.total.mirrorResyncs, mismatches: this.total.mirrorMismatches, fallbacks: this.total.mirrorFallbacks,
      },
      active: count('active'), skipped: count('skipped'), submitted: count('submitted'), prewarm: count('prewarm'),
      expired: count('expired'), idleInstances: count('idleInstances'),
      calls: this.current.callsAvailable ? count('calls') : null, saves: count('saves'), wipes: count('wipes'),
      saveMs: this.time.saveMs.summary(), restoreMs: this.time.restoreMs.summary(),
      wipeMs: this.time.wipeMs.summary(), drawMs: this.time.drawMs.summary(),
    };
  }
}

export class EffectMeter {
  diagnostics = false;
  private render?: RenderMetrics;
  beginRender() {
    if (this.enabled && this.diagnostics) return (this.render ??= new RenderMetrics()).begin();
  }
  endRender() { this.render?.end(); }
  enabled = false;
  gpuEnabled = false;
  gpu = new Timings();
  timer = new EffectGpuTimer();
  setGpu(value: boolean) {
    this.gpuEnabled = value;
    if (!value) this.timer.reset();
  }
  setEnabled(value: boolean) {
    this.enabled = value;
    if (!value) this.timer.reset();
  }
  peak = 0;
  rejected = 0;
  failed = 0;
  private previous?: number;
  private frames = new Timings();
  update = new Timings();
  draw = new Timings();
  reset(active: number) {
    this.timer.reset();
    this.gpu = new Timings();
    this.render = undefined;
    this.peak = active;
    this.rejected = this.failed = 0;
    this.previous = undefined;
    this.frames = new Timings();
    this.update = new Timings();
    this.draw = new Timings();
  }
  interrupt() { this.previous = undefined; }
  frame(now: number) {
    if (this.previous !== undefined && now > this.previous) this.frames.add(now - this.previous);
    this.previous = now;
  }
  snapshot() {
    const frame = this.frames.summary();
    const recent = this.frames.recentMean();
    const gpu = this.gpu.count ? this.gpu.summary() : null;
    return { gpuEnabled: this.gpuEnabled, render: this.render?.snapshot() ?? null, gpu, gpuSamples: this.gpu.count, gpuStatus: this.timer.status,
      gpuBudget60Percent: gpu ? gpu.mean * 6 : null, recentFps: recent ? 1000 / recent : 0, fps: frame.mean ? 1000 / frame.mean : 0, frame, samples: this.frames.count,
      update: this.update.summary(), draw: this.draw.summary(), peak: this.peak,
      rejected: this.rejected, failed: this.failed };
  }
}

export class StressRun {
  readonly ids = new Set<string>();
  readonly settings: StressSettings;
  readonly base: SkillEffectRequest;
  readonly start: number;
  readonly group: string;
  peak = 0;
  attempts = 0;
  started = 0;
  completed = 0;
  cancelled = 0;
  failed = 0;
  rejected = 0;
  skippedBatches = 0;
  submit = new Timings();
  error = '';
  elapsed = 0;
  private next = 0;
  constructor(base: SkillEffectRequest, settings: StressSettings, group: string, now: number) {
    validate(settings);
    this.settings = { ...settings };
    this.base = { ...base, group };
    this.group = group;
    this.start = now;
  }
  // A stalled frame skips missed batches instead of generating a catch-up spike.
  advance(now: number, launch: (req: SkillEffectRequest) => Promise<SkillEffectInstance>, slots = Infinity, measure = true) {
    const { interval, seconds, count } = this.settings;
    this.elapsed = Math.min(seconds * 1000, now - this.start);
    if (this.elapsed >= seconds * 1000) {
      this.skippedBatches += Math.max(0, Math.ceil(this.elapsed / interval) - this.next);
      return false;
    }
    const batch = Math.floor(this.elapsed / interval);
    if (batch < this.next) return true;
    this.skippedBatches += batch - this.next;
    this.next = batch + 1;
    const before = measure ? performance.now() : undefined;
    // Each play reserves its slot synchronously. Account for overflow without creating rejected promises.
    const accepted = Math.max(0, Math.min(count, slots));
    this.attempts += count;
    this.rejected += count - accepted;
    for (let i = 0; i < accepted; i++) {
      void launch(stressRequest(this.base, this.settings, batch * count + i)).catch(error => {
        if (!(error instanceof CapacityError)) this.error = String(error);
      });
    }
    if (before !== undefined) this.submit.add(performance.now() - before);
    return true;
  }
}

export class CapacityError extends Error {}

export function createBenchmark(
  launch: (request: SkillEffectRequest, run: StressRun) => Promise<SkillEffectInstance>,
  stop: (id: string) => void, active: () => number, now = () => performance.now(), limit = () => Infinity,
) {
  const meter = new EffectMeter();
  let current: StressRun | undefined, serial = 0;
  const mode = () => Number(meter.enabled) | (Number(meter.diagnostics) << 1) | (Number(meter.gpuEnabled) << 2);
  let initialMode = mode(), changedMode = false, maxInstances = Infinity;
  function finish(reason: string) {
    const run = current;
    if (!run) return;
    current = undefined;
    run.elapsed = Math.min(run.settings.seconds * 1000, now() - run.start);
    for (const id of run.ids) stop(id);
    benchmark.report = {
      reason, presetId: run.base.presetId, seed: run.base.seed, speed: run.base.speed, settings: run.settings,
      transform: { x: run.base.x, y: run.base.y, rotation: run.base.rotation, mirror: run.base.mirror },
      maxInstances, changedMode: changedMode || mode() !== initialMode, elapsedMs: run.elapsed, attempts: run.attempts, started: run.started,
      completed: run.completed, cancelled: run.cancelled, rejected: run.rejected,
      failed: run.failed, error: run.error, peak: run.peak, skippedBatches: run.skippedBatches,
      submit: run.submit.count ? run.submit.summary() : null, metrics: meter.snapshot(),
    };
    meter.setEnabled(benchmark.monitor && benchmark.sampling);
  }
  function advance(suspended: boolean) {
    if (suspended) meter.interrupt();
    const run = current;
    if (!run) return;
    if (!changedMode && mode() !== initialMode) changedMode = true;
    if (suspended) return finish('宿主暂停');
    if (run.error) return finish('播放失败');
    const before = run.rejected;
    if (!run.advance(now(), req => launch(req, run), limit() - active(), meter.enabled)) finish('已完成');
    if (meter.enabled) meter.rejected += run.rejected - before;
  }
  const benchmark = {
    meter, monitor: false, sampling: true,
    setSampling(value: boolean) {
      benchmark.sampling = value;
      benchmark.setMonitoring(benchmark.monitor);
    },
    report: undefined as StressReport | undefined,
    get current() { return current; },
    setMonitoring(value: boolean) {
      const enabled = benchmark.sampling && (value || !!current);
      if (enabled && !meter.enabled) meter.reset(active());
      benchmark.monitor = value;
      meter.setEnabled(enabled);
    },
    start(request: SkillEffectRequest, settings: StressSettings) {
      if (current) throw Error('已有压力测试运行中');
      current = new StressRun(request, settings, 'skill-effect.stress.' + ++serial, now());
      meter.reset(active());
      meter.setEnabled(benchmark.sampling);
      maxInstances = limit();
      initialMode = mode();
      changedMode = false;
      benchmark.report = undefined;
      advance(false);
    },
    reset() {
      if (current) return;
      meter.reset(active());
      benchmark.report = undefined;
    },
    finish, advance,
  };
  return benchmark;
}

export type StressReport = Pick<StressRun, 'settings' | 'attempts' | 'started' | 'completed' | 'cancelled'
  | 'rejected' | 'failed' | 'error' | 'peak' | 'skippedBatches'> & {
  transform: Pick<SkillEffectRequest, 'x' | 'y' | 'rotation' | 'mirror'>;
  maxInstances: number; changedMode: boolean; reason: string; presetId?: string; seed?: number; speed?: number; elapsedMs: number;
  submit: ReturnType<Timings['summary']> | null; metrics: ReturnType<EffectMeter['snapshot']>;
};
export type EffectBenchmark = ReturnType<typeof createBenchmark>;

// A comparison is descriptive. Scene activity and live inputs can still vary.
export function compareReports(base: StressReport, run: StressReport, sameInputs = true) {
  if (!sameInputs) return { warning: '预设入参不同，请使用相同参数。' };
  if (base.changedMode || run.changedMode) return { warning: '压测期间切换了采样设置，请保持设置一致后重测。' };
  if (base.reason !== '已完成' || run.reason !== '已完成' || !base.metrics.samples || !run.metrics.samples)
    return { warning: '仅比较完整且有采样的压测。' };
  const signature = (r: StressReport) => JSON.stringify([r.presetId, r.seed, r.speed, r.settings, r.transform, r.maxInstances,
    !!r.metrics.render, r.metrics.gpuEnabled, !!r.metrics.gpu, r.metrics.render?.legacy]);
  if (signature(base) !== signature(run)) return { warning: '条件不同，请核对预设、种子、倍速、画面尺寸、变换、压测和采样设置。' };
  const a = base.metrics, b = run.metrics;
  const warnings = [];
  if (base.started !== run.started || base.skippedBatches !== run.skippedBatches ||
      base.rejected !== run.rejected || base.failed !== run.failed || a.peak !== b.peak)
    warnings.push('实际负载不同，请核对启动数、拒绝数、跳批及实例峰值。');
  if ([a, b].some(m => m.render?.mirror.mismatches || m.render?.mirror.fallbacks))
    warnings.push('检测到镜像偏差或实时回退，耗时包含额外查询。');
  return {
    warning: warnings.join(''),
    saveMean: a.render && b.render ? b.render.saveMs.mean - a.render.saveMs.mean : null,
    frameP95: b.frame.p95 - a.frame.p95, cpuMean: b.draw.mean - a.draw.mean,
    gpuMean: a.gpu && b.gpu ? b.gpu.mean - a.gpu.mean : null,
    callsMean: a.render?.calls && b.render?.calls ? b.render.calls.mean - a.render.calls.mean : null,
  };
}
