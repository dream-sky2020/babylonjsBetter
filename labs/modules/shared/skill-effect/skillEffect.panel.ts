import { type EffectBenchmark } from './skillEffect.performance';
import { mountPerformance } from './skillEffect.performancePanel';
import { testGroup, type EffectLog, type EffectRecord } from './skillEffect.debug';
import { mountEffectKeys } from './skillEffect.keys';
import { mountInspector } from './skillEffect.inspector';
import { mountTimeline } from './skillEffect.timeline';
import type { LabContext } from '@/labs/kit/labKit.types';
import { bindInputs } from '@/core/skill-effect/index.js';
import { freshSeed, validSeed } from '@/core/random/random.js';
import { resolveAppAssetUrl } from '@/core/resources/appAssetUrl';
import { validSpeed, type SkillEffectConfig } from './skillEffect.config';
import type { SkillEffectPreset, SkillEffectService, SkillEffectInputs, SkillEffectSnapshot, SkillEffectRequest } from './skillEffect.service';
import { mountTestInputs } from './skillEffect.inputs';
import { scatterPoint } from './skillEffect.sampling';
import { mountPlacement } from './skillEffect.placement';
import './skillEffect.css';

const group = testGroup;
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

export function mountSkillEffectPanel(context: LabContext, api: SkillEffectService, config: SkillEffectConfig, log: EffectLog,
  benchmark: EffectBenchmark, summary: () => Omit<SkillEffectSnapshot, 'instances'>) {
  const { content } = context.ui.addPanel('skill-effect', '技能特效', { defaultCollapsed: !config.panelExpanded });
  content.classList.add('fx-panel');
  content.innerHTML = `
    <div class="fx-line"><input type="search" data-fx="search" placeholder="搜索名称、分类、标签或 ID" aria-label="搜索特效"><button data-fx="refresh">刷新</button></div>
    <div class="fx-line"><select data-fx="preset" aria-label="特效配置"></select><a data-fx="editor" target="_blank" rel="noopener">打开编辑器 ↗</a></div>
    <div class="fx-meta" data-fx="meta"></div>
    <div class="fx-actions"><button data-fx="play">▶ 播放</button><button data-fx="pause">暂停</button><button data-fx="replay" title="沿用上次种子，用当前参数重播">重播</button><button data-fx="stop">停止</button></div>
    <div data-fx="status" role="status"></div>
    <div class="fx-grid">
      <label>倍速<input data-fx="speed" type="number" step="0.1" min="0.01" max="20"></label>
      <label>种子<input data-fx="seed" type="number" min="0" max="4294967295" value="1"></label>
    </div>
    <div class="fx-line"><label><input type="checkbox" data-fx="lock" checked>锁定种子</label><button data-fx="roll">换种子</button></div>
    <div class="fx-options">
      <label><input type="checkbox" data-fx="loop">循环</label>
      <label><input type="checkbox" data-fx="stack">叠加</label>
      <label><input type="checkbox" data-fx="audio">音效</label>
    </div>
    <details open class="fx-timeline"></details>
    <details open><summary>播放位置</summary>
      <div class="fx-grid">
        <label>X<input data-fx="x" type="number" value="0"></label><label>Y<input data-fx="y" type="number" value="0"></label>
        <label>缩放 %<input data-fx="scale" type="number" min="1" max="2000" value="100"></label>
        <label>旋转 °<input data-fx="rotation" type="number" value="0"></label>
      </div>
      <div class="fx-options"><label><input type="checkbox" data-fx="mirror">镜像</label><label><input type="checkbox" data-fx="origin">原点</label></div>
      <div class="fx-line"><button data-fx="center">回到中心</button><button data-fx="selected" title="读取对象树当前选中对象在画面中的位置">取选中对象位置</button></div>
    </details>
    <details open><summary>场景调试</summary>
      <div class="fx-line">
        <select data-fx="mode" aria-label="鼠标播放模式">
          <option value="click">单次点击</option><option value="hold">按住连续播放</option>
          <option value="drag">等距拖动播放</option><option value="fixed">仅设置位置</option>
        </select>
        <label><input type="checkbox" data-fx="pick">点击播放</label>
      </div>
      <label hidden>间隔 ms<input data-fx="interval" type="number" min="50" max="10000" value="250"></label>
      <label hidden>拖动间距 px<input data-fx="distance" type="number" min="4" max="2048" value="64"></label>
      <div class="fx-meta" data-fx="hint"></div>
      <div class="fx-grid">
        <label>网格 px<input data-fx="cell" type="number" min="4" max="1024" value="32"></label>
        <label>散布半径<input data-fx="radius" type="number" min="0" max="4096" value="0"></label>
      </div>
      <div class="fx-options">
        <label><input type="checkbox" data-fx="snap">网格吸附</label>
        <label><input type="checkbox" data-fx="grid">网格</label>
        <label><input type="checkbox" data-fx="cursor">准星与坐标</label>
        <label><input type="checkbox" data-fx="frame">参考框</label>
        <label><input type="checkbox" data-fx="axes">中心线</label>
        <label><input type="checkbox" data-fx="markers">实例位置与 ID</label>
      </div>
    </details>
    <details data-fx="params"><summary>输入参数</summary><div class="fx-inputs" data-fx="inputs"></div><button data-fx="reset">恢复默认参数</button></details>
    <div data-fx="performance"></div>
    <details><summary>调试快捷键</summary>
      <label><input type="checkbox" data-fx="keys">启用特效调试快捷键</label>
      <div class="fx-meta">Space 暂停或继续 · R 重播 · Shift + R 精确重播<br>← → 逐帧 · 加 Shift 跳 10 帧 · Home / End 首尾<br>[ ] 设置起尾 · L 区间循环 · Delete 停止当前调试实例<br>Esc 退出快捷键和点击播放</div>
    </details>
    <details open><summary>实例管理</summary><div data-fx="stats"></div><div data-fx="inspector"></div>
      <button data-fx="all" title="包括其他模块播放的特效">停止全部特效</button>
    </details>`;
  const field = <T extends HTMLElement = HTMLInputElement>(key: string) => content.querySelector<T>('[data-fx="' + key + '"]')!;
  const preset = field<HTMLSelectElement>('preset'), search = field('search'), status = field('status');
  const editor = field<HTMLAnchorElement>('editor');
  const speed = field('speed'), seed = field('seed'), audio = field('audio');
  let disposed = false, revision = 0, sequence = 0, loaded = false, ready = false;
  let catalog: readonly SkillEffectPreset[] = [], specs: SkillEffectInputs = {};
  let readInputs = () => ({} as Record<string, unknown>);
  let lastSeed: number | undefined, currentId = '';
  const names = new Map<string, string>();
  speed.value = String(config.playbackSpeed);
  field('pick').checked = config.clickToPlay;
  field('origin').checked = config.clickToPlay;
  audio.checked = config.audioEnabled;
  audio.disabled = !config.audioEnabled;
  editor.hidden = !import.meta.env.DEV;
  const notify = (text: string, error = false) => {
    status.textContent = text;
    status.dataset.error = String(error);
  };
  const warn = (text: string) => notify(text, true);
  function patch(values: Partial<SkillEffectConfig>) {
    if (context.config) context.config.update('skill-effect', values);
    else Object.assign(config, values);
  }
  function resetInputs() {
    const count = Object.keys(specs).length;
    field('params').hidden = !count;
    field('params').querySelector('summary')!.textContent = '输入参数 · ' + count;
    readInputs = mountTestInputs(field('inputs'), specs);
  }
  function enable(value: boolean) {
    ready = value;
    field('play').disabled = field('replay').disabled = !value || !config.enabled;
  }
  async function select() {
    placement.cancel();
    const ticket = ++revision, id = preset.value;
    sequence++;
    currentId = id;
    enable(false);
    lastSeed = undefined;
    specs = {};
    resetInputs();
    const item = catalog.find(p => p.id === id);
    field('meta').textContent = item ? item.length + ' 帧 · ' + (item.length / 60).toFixed(2) + ' 秒 · ' + item.description : '';
    editor.hidden = !item || !import.meta.env.DEV;
    inspector.release();
    timeline.reset(item?.length ?? 1);
    if (!item) return notify('没有匹配的特效配置。');
    editor.href = resolveAppAssetUrl('labs/standalone/skill-effect-editor-lab/index.html') + '?presetId=' + encodeURIComponent(id);
    notify('正在读取参数…');
    try {
      const declarations = await api.getInputs(id);
      if (ticket !== revision) return;
      specs = declarations;
      resetInputs();
      enable(true);
      notify(config.enabled ? item.id : '此 Lab 已禁用特效。');
    } catch (error) { if (ticket === revision) warn(message(error)); }
  }
  function filter() {
    const previous = search.value.trim() ? preset.value : config.defaultPresetId || preset.value;
    const text = search.value.trim().toLowerCase();
    const groups = new Map<string, HTMLOptGroupElement>();
    preset.replaceChildren();
    for (const item of catalog) {
      if (![item.name, item.path, item.id, ...item.tags].join(' ').toLowerCase().includes(text)) continue;
      const folder = item.path.split('/').slice(0, -1).join(' / ') || '未分类';
      let section = groups.get(folder);
      if (!section) {
        section = document.createElement('optgroup');
        section.label = folder;
        groups.set(folder, section);
        preset.append(section);
      }
      section.append(new Option(item.name, item.id));
    }
    if (Array.from(preset.options).some(o => o.value === previous)) preset.value = previous;
    if (!ready || currentId !== preset.value) void select();
  }
  async function refresh() {
    const ticket = ++revision;
    enable(false);
    search.disabled = preset.disabled = true;
    notify('正在加载特效目录…');
    try {
      catalog = await api.getCatalog(loaded);
      if (ticket !== revision) return;
      loaded = true;
      names.clear();
      for (const item of catalog) names.set(item.id, item.name);
      search.disabled = preset.disabled = false;
      filter();
    } catch (error) { if (ticket === revision) warn(message(error)); }
  }
  field('refresh').onclick = () => { sequence++; void refresh(); };
  preset.onchange = () => { patch({ defaultPresetId: preset.value }); void select(); };
  search.oninput = filter;
  field('reset').onclick = () => { resetInputs(); notify('已恢复默认参数'); };
  field('roll').onclick = () => { seed.value = String(freshSeed(seed.valueAsNumber)); };
  const own = () => api.inspect().instances.filter(i => log.active.get(i.id)?.origin.panel);
  speed.onchange = () => {
    const value = speed.valueAsNumber;
    if (!validSpeed(value)) { speed.value = String(config.playbackSpeed); return warn('倍速需大于 0 且不超过 20。'); }
    patch({ playbackSpeed: value });
    for (const row of own()) api.getInstance(row.id)?.setSpeed(value);
  };
  function stop() {
    placement.cancel();
    timeline.cancel();
    sequence++;
    for (const row of own()) api.stop(row.id);
  }
  function readRequest(replay: boolean, stress = false): SkillEffectRequest {
    const nextSeed = replay && lastSeed !== undefined ? lastSeed
      : field('lock').checked ? validSeed(seed.valueAsNumber) : freshSeed(seed.valueAsNumber);
    const inputs = readInputs();
    bindInputs(specs, inputs, nextSeed, { readMemory: context.memory.readScalar });
    const [x, y, scale, rotation] = ['x', 'y', 'scale', 'rotation'].map(key => field(key).valueAsNumber);
    if (![x, y, scale, rotation].every(Number.isFinite) || scale < 1 || scale > 2000) throw Error('检查坐标、角度及缩放（1% 到 2000%）。');
    if (!validSpeed(speed.valueAsNumber)) throw Error('检查播放倍速。');
    const radius = field('radius').valueAsNumber;
    if (!stress && (!field('radius').checkValidity() || !Number.isFinite(radius))) throw Error('散布半径需为 0 到 4096 的整数。');
    return { presetId: preset.value, group, seed: nextSeed, inputs, speed: speed.valueAsNumber,
      ...scatterPoint({ x, y }, stress ? 0 : radius), scale: scale / 100, rotation, mirror: field('mirror').checked, muted: !audio.checked };
  }
  const timeline = mountTimeline(content, api, frame => void play({ frame, exact: !!timeline.last() }), warn);
  async function play({ replay = false, burst = false, exact = false, frame, batch }: {
    replay?: boolean; burst?: boolean; exact?: boolean; frame?: number; batch?: string;
  } = {}) {
    if (!ready || disposed || !config.enabled) { timeline.cancel(); return; }
    let ticket = sequence;
    try {
      const id = preset.value;
      if (exact && timeline.isExternal()) return;
      const saved = exact ? timeline.last() : undefined;
      const pinned = !exact && !replay && inspector.locked();
      const request = saved ? undefined : readRequest(replay);
      if (!burst) placement.cancel();
      if (!pinned) timeline.begin(burst, frame !== undefined);
      if (replay || exact || (!burst && !field('stack').checked)) {
        for (const row of own()) if (!pinned || row.id !== timeline.last()?.id) api.stop(row.id);
      }
      ticket = ++sequence;
      if (request) lastSeed = request.seed;
      if (lastSeed !== undefined) seed.value = String(lastSeed);
      notify('正在准备 ' + names.get(id));
      const options = { frame, snapshotInputs: true, paused: frame !== undefined,
        range: pinned ? undefined : timeline.bounds(), origin: { panel: true, batch } };
      const instance = await (saved ? saved.replay(options) : api.play(request, options));
      if (disposed || ticket !== sequence) {
        if (options.range || options.paused) instance.stop();
        return;
      }
      if (!api.getInstance(instance.id)) { timeline.cancel(); return; }
      if (!pinned) {
        timeline.follow(instance);
        inspector.follow(instance.id);
      }
      notify((instance.inspect().status === 'paused' ? '已暂停 · ' : '播放中 · ') + names.get(id));
      const result = await instance.finished;
      if (disposed || ticket !== sequence) return;
      if (result.status === 'failed') warn(result.error);
      else if (!burst && result.status === 'completed' && field('loop').checked && preset.value === id) void play({ exact });
      else notify(result.status === 'completed' ? '播放完成' : '已停止');
    } catch (error) {
      if (!disposed && ticket === sequence) {
        timeline.cancel();
        if (burst) placement.cancel();
        if (Object.keys(specs).length) field<HTMLDetailsElement>('params').open = true;
        warn(message(error));
      }
    }
  }
  field('play').onclick = () => void play();
  field('replay').onclick = () => void play({ replay: true });
  field('exact').onclick = () => void play({ exact: true });
  field('stop').onclick = () => { stop(); notify('测试已停止'); };
  field('all').onclick = () => { placement.cancel(); timeline.cancel(); sequence++; api.stopAll(); notify('全部特效已停止'); };
  field('pause').onclick = () => {
    placement.cancel();
    const rows = own();
    const resume = rows.every(i => i.status === 'paused');
    for (const row of rows) {
      const handle = api.getInstance(row.id);
      if (resume) handle?.resume(); else handle?.pause();
    }
    notify(resume ? '已继续测试' : '已暂停测试');
  };
  const placement = mountPlacement(context, content, api, (burst, batch) => void play({ burst, batch }), warn);
  const performancePanel = mountPerformance(context, content, benchmark, summary, config.maxInstances, () => readRequest(false, true));
  const keys = mountEffectKeys(context, content, timeline);
  const inspector = mountInspector(content, api, log, timeline, names, (row, paused) => void copy(row, paused));
  async function copy(row: EffectRecord, paused: boolean) {
    const id = row.request.presetId!;
    const frame = api.getInstance(row.id)?.inspect().frame ?? 0;
    placement.cancel();
    try {
      if (preset.value !== id) {
        search.value = '';
        filter();
        preset.value = id;
        if (preset.value !== id) return warn('当前目录已没有该预设');
        await select();
      }
      if (disposed || !ready || preset.value !== id) return;
      const ticket = ++sequence;
      const instance = await log.copy(row.id, paused);
      if (disposed || ticket !== sequence) { instance.stop(); return; }
      const req = row.request;
      if (paused) instance.seek(frame);
      inspector.release();
      timeline.watch(instance, false);
      inspector.follow(instance.id);
      lastSeed = req.seed;
      seed.value = String(req.seed);
      for (const key of ['speed', 'rotation', 'x', 'y'] as const) field(key).value = String(req[key]);
      field('scale').value = String(req.scale! * 100);
      field('mirror').checked = !!req.mirror;
      field('radius').value = '0';
      field('lock').checked = true;
      audio.checked = config.audioEnabled && !req.muted;
      placement.sync();
      readInputs = mountTestInputs(field('inputs'), specs, row.inputs);
      notify(paused ? '已暂停 · 调试副本' : '播放中 · 调试副本');
    } catch (error) { if (!disposed) warn(message(error)); }
  }
  function update() {
    if (disposed || content.hidden) return;
    const snapshot = api.inspect(), rows = snapshot.instances;
    timeline.reflectState();
    const focused = timeline.last();
    if (!timeline.isExternal() && focused && api.getInstance(focused.id) && /^(已暂停|播放中) · /.test(status.textContent ?? '')) {
      const state = focused.inspect();
      const label = (state.status === 'paused' ? '已暂停 · ' : '播放中 · ') + names.get(state.presetId);
      if (label !== status.textContent) notify(label);
    }
    timeline.update();
    placement.mark(rows);
    const tests = rows.filter(row => log.active.get(row.id)?.origin.panel);
    const paused = tests.length && tests.every(row => row.status === 'paused');
    field('pause').textContent = paused ? '继续' : '暂停';
    field('pause').disabled = field('stop').disabled = !tests.length;
    field('all').disabled = !rows.length;
    field('stats').textContent = '活动 ' + rows.length + ' / ' + config.maxInstances + '  ·  加载 ' + snapshot.loadingCount + '  ·  缓存 ' + snapshot.cachedResourceCount;
    inspector.render(benchmark.current ? rows.filter(row => log.active.has(row.id)) : rows);
  }
  // A single drag event can submit a batch of effects. Reconcile the DOM once.
  let queued = false;
  const unsubscribe = api.subscribe(() => {
    if (queued || disposed || content.hidden || benchmark.current) return;
    queued = true;
    queueMicrotask(() => { queued = false; update(); });
  });
  const unregisterTimeline = context.scheduler.register({ id: 'skill-effect-timeline', phase: 'debug', order: 349,
    description: '特效调试时间轴', enabled: () => !content.hidden && timeline.active(), run: timeline.update });
  const unregister = context.scheduler.register({ id: 'skill-effect-inspector', phase: 'debug', order: 350,
    description: '特效实例帧号', intervalSeconds: .1, enabled: () => (!!log.active.size || !!benchmark.current) && !content.hidden, run: update });
  function toggle() {
    performancePanel.sync();
    keys.sync();
    placement.sync();
    if (!content.hidden && !loaded) void refresh();
    update();
  }
  const observer = new MutationObserver(toggle);
  observer.observe(content, { attributes: true, attributeFilter: ['hidden'] });
  toggle();
  return () => {
    disposed = true;
    revision++;
    observer.disconnect();
    unsubscribe();
    unregisterTimeline();
    unregister();
    performancePanel.dispose();
    keys.dispose();
    placement.dispose();
    stop();
    content.parentElement?.remove();
  };
}
