import { CapacityError, createBenchmark, type StressRun, type RenderFrame } from './skillEffect.performance.ts';
import { createEffectLog, type CapturedPlan } from './skillEffect.debug.ts';
import { validPreset, validSpeed, type SkillEffectConfig } from './skillEffect.config.ts';
import type { SkillEffectInstance, SkillEffectRequest, SkillEffectResult, SkillEffectService,
  SkillEffectState, SkillEffectRange, SkillEffectTransport, SkillEffectSnapshot } from './skillEffect.service.ts';

export type EffectView = { width: number; height: number; x: number; y: number; zoom: number; rotation?: number; mirror?: boolean };
export type Plan = ReturnType<typeof import('../../../../core/skill-effect/effectPlan.js').createEffectPlan>;
export type EffectTrack = {
  plan: Plan;
  capture?: CapturedPlan;
  length: number;
  seek(frame: number): void;
  hasVisual?(): boolean;
  handleCount?(): number;
  draw(view: EffectView): void;
  schedule(frame: number, speed: number, volume: number, end?: number): void;
  silence(): void;
  dispose(): void;
};
export type EffectBackend = {
  prepare(request: SkillEffectRequest & { presetId: string }, signal: AbortSignal, plan?: Plan, snapshotInputs?: boolean, capture?: boolean): Promise<EffectTrack>;
  preload(id: string): Promise<void>;
  getInputs: SkillEffectService['getInputs'];
  getCatalog: SkillEffectService['getCatalog'];
  drawBatch?(draw: () => void, firstDraw?: () => void, stats?: RenderFrame): void;
  gpuContext?(): WebGL2RenderingContext | null;
  readonly size: number;
  dispose(): Promise<void>;
};
type Entry = {
  handle: SkillEffectInstance;
  group: string;
  sync(): void;
  tick(seconds: number): void;
  draw(view: EffectView, stats?: RenderFrame): void;
  finish(result: SkillEffectResult): void;
};
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

export function createSkillEffectManager(config: SkillEffectConfig, backend: EffectBackend, hasPanel = true) {
  const entries = new Map<string, Entry>();
  const listeners = new Set<() => void>();
  let serial = 0, paused = false, hostPaused = false, disposed = false;
  let lastError: string | null = null, lastPlayedPresetId: string | null = null;
  function changed() {
    for (const listener of listeners) {
      try { listener(); } catch (error) { console.error('特效状态监听失败', error); }
    }
  }
  function available() {
    if (disposed) throw Error('特效模块已卸载');
    if (!config.enabled) throw Error('特效模块已禁用');
  }
  let loadingCount = 0, manualPausedCount = 0;
  function summary(): Omit<SkillEffectSnapshot, 'instances'> {
    const prepared = entries.size - loadingCount;
    const pausedCount = paused || hostPaused ? prepared : manualPausedCount;
    return { ready: !disposed && config.enabled, activeCount: entries.size, playingCount: prepared - pausedCount,
      pausedCount, loadingCount, cachedResourceCount: backend.size, lastPlayedPresetId, lastError };
  }
  function inspect(): SkillEffectSnapshot {
    return { ...summary(), instances: Array.from(entries.values(), row => row.handle.inspect()) };
  }

  const debug = hasPanel && config.panelEnabled ? createEffectLog(play) : undefined;
  const benchmark = debug ? createBenchmark(
    (req, run) => play(req, { snapshotInputs: true }, undefined, undefined, run),
    id => entries.get(id)?.handle.stop(), () => entries.size, () => performance.now(), () => config.maxInstances,
  ) : undefined;
  const meter = benchmark?.meter;
  async function play(request: SkillEffectRequest = {}, options: SkillEffectTransport = {}, saved?: Plan, captured?: CapturedPlan, stress?: StressRun): Promise<SkillEffectInstance> {
    available();
    const { presetId = config.defaultPresetId, group = '', x = 0, y = 0, scale = 1, rotation = 0, mirror = false, muted = false } = request;
    const initialSpeed = request.speed ?? config.playbackSpeed;
    let speed = initialSpeed;
    if (!validPreset(presetId)) throw Error('请选择特效配置 ID');
    if (!validSpeed(speed) || ![x, y, scale, rotation].every(Number.isFinite) || scale <= 0) throw Error('特效播放参数无效');
    if (entries.size >= config.maxInstances) {
      if (stress) stress.rejected++;
      else if (meter?.enabled) meter.rejected++;
      throw new CapacityError('已达到特效实例上限');
    }
    const id = 'fx-' + ++serial;
    const cancel = new AbortController();
    let track: EffectTrack | undefined, length = 0, position = 0, manualPause = options.paused ?? false;
    let range: SkillEffectRange | undefined, plan: Plan | undefined;
    function validateRange(value?: SkillEffectRange) {
      if (!value) return;
      const { start, end } = value;
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end >= length) {
        throw RangeError('循环区间必须满足 0 ≤ 起帧 ≤ 尾帧 < 总帧数');
      }
      return { start, end };
    }
    function clamp(frame: number) {
      if (!Number.isSafeInteger(frame)) throw RangeError('帧位置必须是整数');
      return Math.max(range?.start ?? 0, Math.min(range?.end ?? length - 1, frame));
    }
    let result: SkillEffectResult | undefined;
    let resolve!: (result: SkillEffectResult) => void;
    const finished = new Promise<SkillEffectResult>(done => { resolve = done; });
    const frozen = () => paused || hostPaused || manualPause;
    const inspect = (): SkillEffectState => ({
      id, presetId, group, x, y, speed, frame: Math.floor(position), length,
      status: result?.status ?? (!track ? 'loading' : frozen() ? 'paused' : 'playing'),
    });
    function finish(outcome: SkillEffectResult) {
      if (result) return;
      result = outcome;
      if (outcome.status === 'failed') lastError = outcome.error;
      if (!track) loadingCount--;
      else if (manualPause) manualPausedCount--;
      if (outcome.status === 'failed' && meter?.enabled) meter.failed++;
      if (stress) {
        stress.ids.delete(id);
        stress[outcome.status]++;
        if (outcome.status === 'failed') stress.error = outcome.error;
      } else debug?.finish(inspect(), outcome);
      entries.delete(id);
      cancel.abort();
      track?.dispose();
      track = undefined;
      resolve(outcome);
      changed();
    }
    function sync() {
      if (result || !track) return;
      if (frozen() || muted || !config.audioEnabled || !config.volume) track.silence();
      else if (range) track.schedule(position, speed, config.volume, range.end + 1);
      else track.schedule(position, speed, config.volume);
    }
    function relocate(frame: number) {
      if (!track || result) return;
      position = clamp(frame);
      try {
        track.seek(position);
        sync();
        changed();
      } catch (error) {
        finish({ status: 'failed', error: message(error) });
        throw error;
      }
    }
    function setPaused(value: boolean) {
      if (result || value === manualPause) return;
      if (track) manualPausedCount += value ? 1 : -1;
      manualPause = value;
      sync();
      changed();
    }
    const handle: SkillEffectInstance = {
      id, finished, inspect, stop: () => finish({ status: 'cancelled' }),
      pause: () => setPaused(true), resume: () => setPaused(false),
      seek: relocate,
      setLoopRange(value) {
        if (!track || result) return;
        range = validateRange(value);
        relocate(Math.floor(position));
      },
      async replay(settings) {
        if (!plan) throw Error('暂无可重播的播放计划');
        return play({ presetId, group, x, y, scale, rotation, mirror, muted, speed: initialSpeed, seed: plan.seed }, { origin: options.origin, ...settings }, plan, captured);
      },
      setSpeed(value) {
        if (!validSpeed(value)) throw Error('特效倍速必须大于 0 且不超过 20');
        if (result || speed === value) return;
        speed = value;
        sync();
        changed();
      },
    };
    // This view belongs to the instance and is borrowed only during synchronous drawing.
    const local: EffectView = { x: 0, y: 0, zoom: 1, width: 0, height: 0 };
    const entry: Entry = {
      handle, group, sync, finish,
      tick(seconds) {
        if (!track || frozen()) return;
        const previous = Math.floor(position);
        const next = position + seconds * 60 * speed;
        if (range && next >= range.end + 1) {
          const span = range.end + 1 - range.start;
          position = range.start + (next - range.start) % span;
          track.seek(Math.floor(position));
          sync();
          return;
        }
        position = Math.min(track.length, next);
        if (position >= track.length) finish({ status: 'completed' });
        else if (Math.floor(position) !== previous) track.seek(Math.floor(position));
      },
      draw(view, stats) {
        if (!track) return;
        if (track.hasVisual?.() === false) {
          if (stats) {
            stats.idleInstances++;
            stats.prewarm += track.handleCount?.() ?? 0;
          }
          return;
        }
        local.width = view.width;
        local.height = view.height;
        local.x = (view.x - x) / scale;
        local.y = (view.y - y) / scale;
        local.zoom = view.zoom * scale;
        if (rotation || view.rotation !== undefined) local.rotation = rotation || view.rotation;
        else if (local.rotation !== undefined) delete local.rotation;
        if (mirror || view.mirror !== undefined) local.mirror = mirror || view.mirror;
        else if (local.mirror !== undefined) delete local.mirror;
        track.draw(local);
      },
    };
    if (stress) {
      stress.ids.add(id);
      stress.peak = Math.max(stress.peak, stress.ids.size);
    } else debug?.start(id, { presetId, group, x, y, scale, rotation, mirror, muted, speed: initialSpeed, seed: request.seed }, options.origin);
    entries.set(id, entry);
    loadingCount++;
    if (meter?.enabled) meter.peak = Math.max(meter.peak, entries.size);
    changed();
    try {
      // A stopped request should return even if a shared asset is still loading.
      const pending = backend.prepare({ ...request, presetId }, cancel.signal, saved, options.snapshotInputs, !!debug && !stress).then(prepared => {
        if (!result) return prepared;
        prepared.dispose();
      });
      const prepared = await Promise.race([pending, finished.then(() => undefined)]);
      if (!prepared) return handle;
      if (result) { prepared.dispose(); return handle; }
      track = prepared;
      loadingCount--;
      if (manualPause) manualPausedCount++;
      length = track.length;
      plan = track.plan;
      captured = captured ?? track.capture;
      if (plan && !stress) debug?.prepared(id, plan.seed, captured);
      range = validateRange(options.range);
      position = clamp(options.frame ?? 0);
      if (position) track.seek(position);
      if (stress) stress.started++;
      lastPlayedPresetId = presetId;
      sync();
      changed();
      return handle;
    } catch (error) {
      if (result) return handle;
      finish({ status: 'failed', error: message(error) });
      throw error;
    }
  }
  function stopWhere(match: (row: Entry) => boolean) {
    const targets = [...entries.values()].filter(match);
    for (const row of targets) row.handle.stop();
    return targets.length;
  }
  function syncAll() {
    each(row => row.sync());
    changed();
  }
  function each(run: (entry: Entry) => void) {
    for (const entry of entries.values()) {
      try { run(entry); }
      catch (error) { entry.finish({ status: 'failed', error: message(error) }); }
    }
  }
  const service: SkillEffectService = {
    play: (request, options) => play(request, options), inspect, getCatalog: backend.getCatalog, getInputs: backend.getInputs,
    async preload(id) {
      available();
      if (!validPreset(id)) throw Error('特效配置 ID 无效');
      try { await backend.preload(id); }
      catch (error) { lastError = message(error); throw error; }
      finally { if (!disposed) changed(); }
    },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    getInstance: id => entries.get(id)?.handle,
    stop(id) { const entry = entries.get(id); entry?.handle.stop(); return !!entry; },
    stopGroup: group => stopWhere(entry => entry.group === group),
    stopAll() {
      const count = entries.size;
      benchmark?.finish('全部停止');
      stopWhere(() => true);
      return count;
    },
    pauseAll() { if (!paused) { paused = true; syncAll(); } },
    resumeAll() { if (paused) { paused = false; syncAll(); } },
  };
  return {
    service, debug, benchmark, summary,
    tick(seconds: number, suspend: boolean) {
      if (!config.enabled && (entries.size || benchmark?.current)) service.stopAll();
      benchmark?.advance(suspend || paused);
      const start = meter?.enabled && !suspend && !paused ? performance.now() : undefined;
      if (suspend !== hostPaused) { hostPaused = suspend; syncAll(); }
      if (entries.size && !suspend && !paused) each(entry => entry.tick(seconds));
      if (start !== undefined) meter!.update.add(performance.now() - start);
    },
    draw(view: EffectView) {
      const measure = meter?.enabled && !hostPaused && !paused;
      const context = measure && meter.gpuEnabled ? backend.gpuContext : undefined;
      let timed = false, submitted = false;
      const firstDraw = context && meter ? () => {
        submitted = true;
        timed = meter.timer.begin(context, true, ms => meter.gpu.add(ms));
      } : undefined;
      const stats = measure ? meter.beginRender() : undefined;
      const start = measure ? performance.now() : undefined;
      try {
        if (entries.size > loadingCount && view.width > 0 && view.height > 0 && view.zoom > 0) {
          const draw = () => each(entry => entry.draw(view, stats));
          if (backend.drawBatch) backend.drawBatch(draw, firstDraw, stats);
          else { firstDraw?.(); draw(); }
        }
      } finally {
        if (stats) meter!.endRender();
        if (timed) meter!.timer.end();
        // Drain an outstanding query even if the final effect ended this frame.
        if (!submitted && context && meter) meter.timer.begin(context, false, ms => meter.gpu.add(ms));
      }
      if (start !== undefined) {
        meter!.draw.add(performance.now() - start);
        meter!.frame(start);
      }
    },
    async dispose() {
      if (disposed) return;
      disposed = true;
      listeners.clear();
      service.stopAll();
      meter?.setEnabled(false);
      debug?.dispose();
      await backend.dispose();
    },
  };
}
