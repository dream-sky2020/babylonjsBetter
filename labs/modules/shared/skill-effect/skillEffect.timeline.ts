import type { SkillEffectInstance, SkillEffectRange, SkillEffectService } from './skillEffect.service';

export function mountTimeline(panel: HTMLElement, api: SkillEffectService, startPaused: (frame: number) => void,
  warn: (message: string) => void) {
  const container = panel.querySelector<HTMLElement>('.fx-timeline')!;
  container.innerHTML = `
    <summary>时间轴 · <span data-fx="time"></span></summary>
    <input type="range" aria-label="播放帧" data-fx="scrub" min="0" step="1" value="0">
    <div class="fx-transport">
      <button data-fx="runFrame" title="仅暂停或继续时间轴上的实例" disabled>▶</button>
      <button data-fx="prev" title="上一帧">−1 帧</button>
      <input aria-label="当前帧" data-fx="frameIndex" type="number" min="0" step="1" value="0">
      <button data-fx="next" title="下一帧">+1 帧</button>
      <button data-fx="exact" title="重用上次播放计划、落点、变换和初始倍速">精确重播</button>
    </div>
    <div class="fx-grid">
      <label>起帧<input data-fx="from" type="number" min="0" value="0"></label>
      <label>尾帧<input data-fx="to" type="number" min="0" value="0"></label>
    </div>
    <div class="fx-endpoints">
      <label><input type="checkbox" data-fx="range">区间循环</label>
      <button data-fx="setFrom">设为起帧</button><button data-fx="setTo">设为尾帧</button>
    </div>
    <div class="fx-rates">${[0.1,0.25,0.5,1,2,4].map(v => '<button data-rate="'+v+'">'+v+'×</button>').join('')}</div>`;
  const field = (key: string) => panel.querySelector<HTMLInputElement>('[data-fx="' + key + '"]')!;
  const scrub = field('scrub'), index = field('frameIndex'), from = field('from'), to = field('to');
  const range = field('range'), loop = field('loop'), time = field('time'), exact = field('exact');
  const runFrame = field('runFrame');
  let external = false, readOnly = false;
  let latest: SkillEffectInstance | undefined;
  let current = 0, end = 0, pending: number | undefined, raf = 0, loading = false;
  const live = () => latest && api.getInstance(latest.id);
  function bounds(): SkillEffectRange | undefined {
    if (!range.checked) return;
    return { start: Number(from.value), end: Number(to.value) };
  }
  function show(frame: number) {
    current = frame;
    scrub.value = String(frame);
    if (document.activeElement !== index) index.value = String(frame);
    time.textContent = (live()?.id ?? '预览') + ' · ' + frame + ' / ' + end + ' 帧 · ' + (frame / 60).toFixed(2) + ' s';
  }
  function length(frames: number) {
    const full = Number(to.value) === end;
    end = Math.max(0, frames - 1);
    for (const input of [scrub, index, from, to]) input.max = String(end);
    to.value = String(full ? end : Math.min(end, Number(to.value)));
    from.value = String(Math.min(Number(to.value), Number(from.value)));
  }
  function cancel() {
    cancelAnimationFrame(raf);
    raf = 0;
    pending = undefined;
    loading = false;
  }
  function protect(original: boolean, control = false) {
    external = original;
    readOnly = external && !control;
    for (const key of ['prev', 'next', 'scrub', 'frameIndex']) field(key).disabled = readOnly;
    for (const key of ['from', 'to', 'range', 'setFrom', 'setTo']) field(key).disabled = external;
    exact.disabled = external || !latest;
  }
  function reset(frames: number) {
    protect(false);
    cancel();
    if (range.checked) live()?.stop();
    latest = undefined;
    range.checked = false;
    runFrame.disabled = true;
    exact.disabled = true;
    length(frames);
    from.value = '0';
    to.value = String(end);
    show(0);
  }
  function reflectState() {
    const target = live();
    runFrame.disabled = readOnly || !target || loading;
    const paused = target?.inspect().status === 'paused';
    runFrame.textContent = !target || paused ? '▶' : 'Ⅱ';
    runFrame.setAttribute('aria-label', paused ? '继续当前实例' : '暂停当前实例');
  }
  runFrame.onclick = () => {
    const target = live();
    if (target?.inspect().status === 'paused') target.resume();
    else target?.pause();
  };
  function applySeek() {
    raf = 0;
    if (pending === undefined || loading || readOnly || (external && !live())) return;
    const instance = live();
    if (!instance) {
      loading = true;
      startPaused(pending);
      return;
    }
    const frame = pending;
    pending = undefined;
    try {
      instance.pause();
      instance.seek(frame);
      show(instance.inspect().frame);
    } catch (error) { warn(String(error)); }
  }
  function seek(frame: number) {
    if (readOnly || (external && !live()) || (!external && field('play').disabled)) return;
    const limits = bounds();
    pending = Math.max(limits?.start ?? 0, Math.min(limits?.end ?? end, Math.round(frame)));
    live()?.pause();
    show(pending);
    if (!raf) raf = requestAnimationFrame(applySeek);
  }
  function updateRange() {
    if (range.checked) loop.checked = false;
    try {
      const instance = live();
      if (instance) {
        instance.setLoopRange(bounds());
        show(instance.inspect().frame);
      }
    } catch (error) { warn(String(error)); }
  }
  function setEndpoint(input: HTMLInputElement, frame: number) {
    input.value = String(Math.max(0, Math.min(end, Math.round(frame))));
    if (+from.value > +to.value) (input === from ? to : from).value = input.value;
    if (range.checked) updateRange();
  }
  from.onchange = () => setEndpoint(from, Number(from.value));
  to.onchange = () => setEndpoint(to, Number(to.value));
  field('setFrom').onclick = () => setEndpoint(from, current);
  field('setTo').onclick = () => setEndpoint(to, current);
  range.onchange = updateRange;
  loop.onchange = () => {
    if (loop.checked && range.checked) { range.checked = false; updateRange(); }
  };
  scrub.oninput = () => seek(Number(scrub.value));
  index.onchange = () => { seek(Number(index.value)); index.value = String(current); };
  index.onblur = () => { index.value = String(current); };
  field('prev').onclick = () => seek(current - 1);
  field('next').onclick = () => seek(current + 1);
  container.querySelectorAll<HTMLButtonElement>('[data-rate]').forEach(button => {
    button.onclick = () => {
      if (external) {
        if (!readOnly) live()?.setSpeed(Number(button.dataset.rate));
        return;
      }
      const speed = field('speed');
      speed.value = button.dataset.rate!;
      speed.dispatchEvent(new Event('change'));
    };
  });
  reset(1);
  return {
    reset, cancel, bounds, reflectState,
    jump: (amount: number) => seek(current + amount),
    go: (last: boolean) => seek(last ? end : 0),
    watch(instance: SkillEffectInstance, original: boolean, control = false) {
      cancel();
      if (range.checked && live() && latest !== instance) {
        range.checked = false;
        live()?.setLoopRange();
      }
      latest = instance;
      protect(original, control);
      length(instance.inspect().length);
      show(instance.inspect().frame);
      reflectState();
    },
    isExternal: () => external,
    last: () => latest,
    active: () => !loading && !!live(),
    begin(burst: boolean, seeking: boolean) {
      if (external) { latest = undefined; protect(false); }
      if (!seeking) cancel();
      if (range.checked && live()) latest!.stop();
      if (burst) range.checked = false;
      loading = true;
    },
    follow(instance: SkillEffectInstance) {
      protect(false);
      latest = instance;
      loading = false;
      reflectState();
      exact.disabled = false;
      length(instance.inspect().length);
      if (pending !== undefined && pending !== instance.inspect().frame) applySeek();
      else { pending = undefined; show(instance.inspect().frame); }
    },
    update() {
      if (!latest || loading || pending !== undefined) return;
      if (external && !live()) { reset(end + 1); return; }
      const state = latest.inspect();
      const frame = Math.min(end, state.frame);
      if (frame !== current || (!live() && time.textContent?.startsWith(latest.id))) show(frame);
    },
  };
}
