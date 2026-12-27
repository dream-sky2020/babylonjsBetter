import type { CapturedPlan } from './skillEffect.debug';
import { effectPlanFromInputs } from '@/core/skill-effect/effectPlan.js';
import { resolveAppAssetUrl } from '@/core/resources/appAssetUrl';
import { createBabylonEffectPool, decode, readEffectResource, root } from '@/core/skill-effect/index.js';
import type { LabContext } from '@/labs/kit/labKit.types';
import type { SkillEffectConfig } from './skillEffect.config';
import type { EffectBackend } from './skillEffect.runtime';
import { readSkillEffectLibrary, type SkillEffectLibrary as Library } from '@/core/skill-effect/library';

type Pool = Awaited<ReturnType<typeof createBabylonEffectPool>>;
type Document = ReturnType<typeof decode>;
const assetRoot = resolveAppAssetUrl(root);
let script: Promise<unknown> | undefined;

function capturePlan(doc: Document, inputs: Record<string, unknown>, seed: number): CapturedPlan {
  return { inputs, build: () => effectPlanFromInputs(doc, inputs, seed) };
}

function loadRuntime() {
  const global = window as Window & { effekseer?: unknown };
  if (global.effekseer) return Promise.resolve(global.effekseer);
  if (!script) {
    const tag = document.createElement('script');
    tag.src = assetRoot + 'runtime/effekseer.min.js';
    script = new Promise((resolve, reject) => {
      tag.onload = () => global.effekseer ? resolve(global.effekseer) : reject(Error('Effekseer 初始化失败'));
      tag.onerror = () => reject(Error('无法加载 Effekseer 运行库'));
      document.head.append(tag);
    });
    script.catch(() => { script = undefined; tag.remove(); });
  }
  return script;
}

export function createSkillEffectBackend(context: LabContext, config: SkillEffectConfig): EffectBackend {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const docs = new Map<string, Promise<Document>>();
  let library: Promise<Library> | undefined, opening: Promise<Pool> | undefined, pool: Pool | undefined;
  let audio: AudioContext | undefined;
  const unlock = () => {
    if (audio?.state === 'suspended') void audio.resume().catch(() => {});
  };
  async function read(url: string) {
    signal.throwIfAborted();
    const response: Response = await readEffectResource(url, signal);
    if (!response.ok) throw Error('特效资源读取失败 ' + response.status + ' ' + url);
    return response;
  }
  function catalog() {
    if (!library) {
      const job = readSkillEffectLibrary(signal);
      library = job;
      job.catch(() => { if (library === job) library = undefined; });
    }
    return library;
  }
  function load(id: string) {
    const cached = docs.get(id);
    if (cached) return cached;
    const job = (async () => {
      const lib = await catalog();
      const item = lib.items.find(entry => entry.id === id);
      if (!item || item.error) throw Error(item?.error ?? '未找到特效配置 ' + id);
      const path = import.meta.env.DEV ? '/api/skill-effects?id=' + encodeURIComponent(id)
        : resolveAppAssetUrl('config/' + lib.byId![id].split('/').map(encodeURIComponent).join('/'));
      const response = await read(path);
      const doc = decode(import.meta.env.DEV ? await response.json() : await response.text());
      if (doc.id !== id) throw Error('特效配置 ID 不匹配 ' + id);
      return doc;
    })();
    docs.set(id, job);
    job.catch(() => { if (docs.get(id) === job) docs.delete(id); });
    return job;
  }
  async function open() {
    const { canvas, engine } = context;
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (!gl || engine.isWebGPU) throw Error('特效模块需要 Babylon.js WebGL 引擎');
    const [runtime, assets] = await Promise.all([loadRuntime(), read(assetRoot + 'catalog.json')
      .then(response => response.json() as Promise<{path: string}[]>)]);
    signal.throwIfAborted();
    if (config.audioEnabled && !audio && typeof AudioContext !== 'undefined') {
      audio = new AudioContext();
      window.addEventListener('pointerdown', unlock, { signal });
      window.addEventListener('keydown', unlock, { signal });
      unlock();
    }
    pool = await createBabylonEffectPool({ engine, gl, runtime, audio, assetRoot, assetMap: new Map(assets.map(a => [a.path, a])) });
    return pool;
  }
  function resources() {
    signal.throwIfAborted();
    if (!opening) {
      opening = open();
      opening.catch(() => { opening = undefined; });
    }
    return opening;
  }
  return {
    drawBatch(draw, firstDraw, stats) { if (pool) pool.drawBatch(draw, firstDraw, stats); else draw(); },
    gpuContext: () => context.engine.isWebGPU ? null : context.canvas.getContext('webgl2'),
    get size() { return pool?.size ?? 0; },
    async getInputs(id) {
      return structuredClone((await load(id)).inputs ?? {});
    },
    async getCatalog(refresh = false) {
      signal.throwIfAborted();
      if (refresh) { docs.clear(); library = undefined; }
      return structuredClone((await catalog()).items.filter(item => item.id && !item.error));
    },
    async preload(id) {
      const doc = await load(id);
      await (await resources()).preload(doc);
    },
    async prepare(request, cancel, saved, snapshotInputs, capture) {
      cancel.throwIfAborted();
      const doc = saved ? undefined : await load(request.presetId);
      cancel.throwIfAborted();
      const resourcesReady = await resources();
      cancel.throwIfAborted();
      const player = resourcesReady.create();
      const close = () => { void player.dispose(); };
      cancel.addEventListener('abort', close, { once: true });
      try {
        let values: Record<string, unknown> | undefined;
        const captureInputs = capture ? (input: Record<string, unknown>) => {
          // Unused live bindings may be unavailable. Diagnostics must never reject a valid playback.
          try { values = structuredClone(input); } catch { values = undefined; }
        } : undefined;
        const plan = saved
          ? (await player.prepare(saved.clips, 0, saved.seed) ? saved : null)
          : await player.prepareEffect(doc!, request.inputs, 0, { seed: request.seed, snapshotInputs, captureInputs, readMemory: context.memory.readScalar });
        cancel.throwIfAborted();
        if (!plan) throw Error('特效准备已取消');
        return { plan, capture: values && doc ? capturePlan(doc, values, plan.seed) : undefined, length: plan.length, hasVisual: player.hasVisual, handleCount: player.handleCount, draw: player.draw, seek: player.seek, schedule: player.schedule,
          silence: player.silence, dispose: close };
      } catch (error) {
        close();
        throw error;
      } finally {
        cancel.removeEventListener('abort', close);
      }
    },
    async dispose() {
      lifetime.abort();
      docs.clear();
      library = undefined;
      try {
        const ready = await opening?.catch(() => undefined);
        await ready?.dispose();
      } finally { await audio?.close(); }
    },
  };
}
