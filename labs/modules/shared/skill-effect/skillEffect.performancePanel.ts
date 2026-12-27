import type { LabContext } from '@/labs/kit/labKit.types';
import { stage } from '@/core/skill-effect/projection.js';
import type { SkillEffectRequest, SkillEffectSnapshot } from './skillEffect.service';
import { compareReports, type StressReport, type EffectBenchmark, type StressSettings } from './skillEffect.performance';

type Summary = Omit<SkillEffectSnapshot, 'instances'>;
export function mountPerformance(context: LabContext, content: HTMLElement, benchmark: EffectBenchmark,
  summary: () => Summary, limit: number, request: () => SkillEffectRequest) {
  const box = content.querySelector<HTMLElement>('[data-fx="performance"]')!;
  box.innerHTML = `
    <details data-fx="stress"><summary>压力测试</summary>
      <fieldset>
        <div class="fx-grid">
          <label>每批个数<input type="number" data-fx="count" min="1" max="256" value="10"></label>
          <label>间隔 ms<input type="number" data-fx="period" min="16" max="60000" value="100"></label>
          <label>时长 s<input type="number" data-fx="seconds" min="1" max="300" value="10"></label>
          <select data-fx="area" aria-label="生成范围"><option value="viewport">整个画面</option>
            <option value="stage">参考框内</option><option value="point">当前 X / Y</option></select>
          <label>最小 %<input type="number" data-fx="minScale" value="50" min="1" max="2000"></label>
          <label>最大 %<input type="number" data-fx="maxScale" value="150" min="1" max="2000"></label>
        </div>
        <div class="fx-options">
          <label><input type="checkbox" data-fx="rotateRandom" checked>随机旋转</label>
          <label><input type="checkbox" data-fx="mirrorRandom" checked>随机镜像</label>
          <label><input type="checkbox" data-fx="silent" checked>静音</label>
        </div>
      </fieldset>
      <div class="fx-meta" data-fx="estimate"></div>
      <div class="fx-grid"><button data-fx="startStress">开始压测</button><button data-fx="stopStress" disabled>停止压测</button></div>
      <progress data-fx="progress" max="1" value="0"></progress>
      <div data-fx="stressResult" role="status">选择预设后开始。压测独立分组，结束后自动清理。</div>
      <button data-fx="exportStress" disabled>导出本轮报告 JSON</button>
      <div class="fx-grid"><button data-fx="pinReport" disabled>设为对照</button><button data-fx="clearReport" disabled>移除对照</button></div>
      <div data-fx="comparison" class="fx-meta"></div>
    </details>
    <details data-fx="meter"><summary>性能统计</summary>
      <div class="fx-options"><label><input type="checkbox" data-fx="sampling" checked>允许统计（含压测）</label>
        <label><input type="checkbox" data-fx="monitor">持续采样</label>
        <label><input type="checkbox" data-fx="gpu">GPU 计时</label>
        <label><input type="checkbox" data-fx="diagnostics">渲染诊断</label>
        <button data-fx="resetMeter">清零统计</button></div>
      <div data-fx="metrics"></div><div data-fx="gpuStats"></div>
      <table><thead><tr><th>耗时 ms</th><th>平均</th><th>P95</th><th>峰值</th></tr></thead>
        <tbody></tbody></table>
      <section data-fx="detailsRender" hidden>
        <div data-fx="renderStats"></div>
        <div data-fx="mirrorStats"></div>
        <table><thead><tr><th>每帧数量</th><th>末帧</th><th>平均</th><th>峰值</th></tr></thead><tbody></tbody></table>
        <div class="fx-meta">首批及此后每 120 个统一绘制批次校验一次。实时读取只统计镜像覆盖的九项。诊断会增加 CPU 开销。分段计时已包含在 CPU 绘制中。空实例和跳过的片段按不同单位计数。</div>
      </section>
      <div class="fx-meta">默认仅压测时采样。GPU 只测特效绘制，预算按 60 FPS（16.67 ms）计算，与整卡利用率不同。FPS 为场景渲染帧率。CPU 绘制含提交。P95 取最近 1024 次。发射按批统计。</div>
    </details>`;
  const field = (key: string) => box.querySelector<HTMLInputElement>('[data-fx="' + key + '"]')!;
  const stress = box.querySelector<HTMLDetailsElement>('[data-fx="stress"]')!;
  const stats = box.querySelector<HTMLDetailsElement>('[data-fx="meter"]')!;
  const monitor = field('monitor'), result = field('stressResult'), progress = field('progress');
  const start = field('startStress'), stop = field('stopStress'), reset = field('resetMeter'), download = field('exportStress');
  const form = box.querySelector('fieldset')!, meter = benchmark.meter;
  const rows = ['场景帧间隔','特效更新','CPU 绘制','GPU 绘制','压测发射 / 批','状态保存','片段提交','状态恢复','缓存清理'].map(label => {
    const row = box.querySelector('tbody')!.insertRow();
    row.insertCell().textContent = label;
    for (let i = 0; i < 3; i++) row.insertCell();
    return row;
  });
  const detail = field('detailsRender');
  const paths: Record<string, string> = {
    idle: '等待绘制', mirror: '镜像', check: '实时校验', resync: '已重新同步',
    fallback: '实时回退', direct: '直接查询', legacy: '兼容绘制', lost: '上下文丢失',
  };
  const countsTable = detail.querySelector('table')!;
  const countRows = ['提交片段','Draw Call','跳过片段','预热片段','失效片段','空实例','状态保存','缓存清理'].map(label => {
    const row = countsTable.querySelector('tbody')!.insertRow();
    row.insertCell().textContent = label;
    for (let i = 0; i < 3; i++) row.insertCell();
    return row;
  });
  let baseline: StressReport | undefined;
  // Compare configured inputs locally without embedding their values in exported reports.
  let baselineInputs = '', currentInputs = '';
  function comparison(report?: StressReport) {
    field('pinReport').disabled = report?.reason !== '已完成' || !report.metrics.samples || report.changedMode || report === baseline;
    field('clearReport').disabled = !baseline;
    const output = field('comparison');
    if (!baseline) { output.textContent = '锁定种子，完成压测后可设为本次会话的对照。'; return; }
    const title = '对照 · ' + baseline.presetId + ' · 种子 ' + baseline.seed;
    if (!report || report === baseline) { output.textContent = title; return; }
    const diff = compareReports(baseline, report, baselineInputs === currentInputs);
    const delta = (v: number) => (v > 0 ? '+' : '') + v.toFixed(2);
    output.textContent = [title, diff.warning, diff.cpuMean == null ? '' :
      '本轮减对照 · CPU 均值 ' + delta(diff.cpuMean) + ' ms · 帧间隔 P95 ' + delta(diff.frameP95!) + ' ms',
      diff.gpuMean == null ? '' : 'GPU 均值 ' + delta(diff.gpuMean) + ' ms',
      diff.saveMean == null ? '' : '状态保存均值 ' + delta(diff.saveMean) + ' ms',
      diff.callsMean == null ? '' : 'Draw Call 均值 ' + delta(diff.callsMean),
    ].filter(Boolean).join('\n');
  }
  function settings(): StressSettings {
    const width = context.engine.getRenderWidth(), height = context.engine.getRenderHeight();
    const zoom = Math.min(width / stage.width, height / stage.height);
    const area = field('area').value as StressSettings['area'];
    return { renderWidth: width, renderHeight: height, count: field('count').valueAsNumber, seconds: field('seconds').valueAsNumber,
      interval: field('period').valueAsNumber, minScale: field('minScale').valueAsNumber,
      maxScale: field('maxScale').valueAsNumber, area, rotate: field('rotateRandom').checked,
      mirror: field('mirrorRandom').checked, muted: field('silent').checked,
      width: area === 'viewport' ? width / zoom : stage.width, height: area === 'viewport' ? height / zoom : stage.height };
  }
  function estimate() {
    const { count, interval, seconds } = settings();
    field('estimate').textContent = form.querySelector(':invalid') || !(count && interval && seconds)
      ? '请检查批量、间隔、时长和缩放值。'
      : '目标 ' + (1000 * count / interval).toFixed(1) + ' 个/秒 · 共 ' + count * Math.ceil(seconds * 1000 / interval) + ' 次 · 共享上限 ' + limit;
  }
  let error = '';
  function render() {
    const run = benchmark.current, report = benchmark.report;
    const counts = run ?? report;
    form.disabled = reset.disabled = !!run;
    stop.disabled = !run;
    start.disabled = !!run || content.querySelector<HTMLButtonElement>('[data-fx="play"]')!.disabled;
    download.disabled = !report;
    comparison(report);
    monitor.disabled = field('diagnostics').disabled = field('gpu').disabled = !benchmark.sampling;
    const state = summary();
    const seconds = (run?.elapsed ?? report?.elapsedMs ?? 0) / 1000;
    progress.value = String(counts ? seconds / counts.settings.seconds : 0);
    if (error) result.textContent = error;
    else if (counts) result.textContent = [
      (run ? '压测中' : report!.reason) + ' · ' + (run?.base.presetId ?? report?.presetId) + ' · ' + seconds.toFixed(1) + ' s',
      '请求 ' + counts.attempts + ' · 已启动 ' + counts.started + ' · 容量拒绝 ' + counts.rejected + ' · 失败 ' + counts.failed,
      '压测活动 ' + (run?.ids.size ?? 0) + ' · 峰值 ' + counts.peak + ' · 完成 ' + counts.completed + ' · 清理 ' + counts.cancelled,
      '跳过 ' + counts.skippedBatches + ' 批 · 种子 ' + (run?.base.seed ?? report?.seed), counts.error,
    ].filter(Boolean).join('\n');
    else result.textContent = '选择预设后开始。压测独立分组，结束后自动清理。';
    if (!benchmark.sampling) {
      field('metrics').textContent = '采样关闭 · 压测仅记录请求与实例计数';
      field('gpuStats').textContent = '';
      detail.hidden = true;
      for (const row of rows) row.hidden = true;
      return;
    }
    const sample = meter.enabled ? meter.snapshot() : report?.metrics ?? meter.snapshot();
    const metrics = field('metrics');
    metrics.textContent = [
      (meter.enabled ? '采样中' : report ? '上轮压测' : '采样关闭') + ' · ' + (sample.fps ? sample.fps.toFixed(1) : '—') + ' 平均 FPS · ' + sample.samples + ' 次帧间隔',
      meter.enabled ? '近期 FPS ' + (sample.recentFps ? sample.recentFps.toFixed(1) : '—') : '',
      '当前活动 ' + state.activeCount + ' / ' + limit + ' · 加载 ' + state.loadingCount + ' · 缓存 ' + state.cachedResourceCount,
      '总峰值 ' + sample.peak + ' · 容量拒绝 ' + sample.rejected + ' · 失败 ' + sample.failed,
    ].filter(Boolean).join('\n');
    field('gpuStats').textContent = 'GPU · ' + [
      meter.enabled || report ? sample.gpuStatus : '采样关闭',
      sample.gpu ? sample.gpuSamples + ' 次 · 平均占 60 FPS 帧预算 ' + sample.gpuBudget60Percent!.toFixed(1) + '%' : '',
    ].filter(Boolean).join(' · ');
    const diag = sample.render;
    detail.hidden = !diag && !meter.diagnostics;
    countsTable.hidden = !diag;
    field('renderStats').textContent = diag ?
      (meter.enabled && meter.diagnostics ? '诊断中' : '诊断快照') + ' · ' + diag.frames + ' 帧 · 空帧 ' + diag.empty +
      (diag.legacy ? ' · 兼容路径，状态耗时含在提交中' : '') : '开启持续采样或开始压测后显示诊断。';
    const mirror = diag?.mirror;
    const mirrorStats = field('mirrorStats');
    mirrorStats.textContent = mirror ? [
      '最近路径 · ' + paths[mirror.path] + '　镜像命中 ' + mirror.hits + ' 批',
      '实时读取 ' + mirror.queries + ' 项 · 校验 ' + mirror.checks + ' 批 · 重新同步 ' + mirror.resyncs + ' 批',
      '偏差 ' + mirror.mismatches + ' 批 · 回退 ' + mirror.fallbacks + ' 批' +
        (mirror.lastMismatch ? ' · 最近偏差 ' + mirror.lastMismatch : ''),
    ].join('\n') : '';
    mirrorStats.classList.toggle('fx-mirror-warning', !!(mirror?.mismatches || mirror?.fallbacks || mirror?.path === 'lost'));
    if (diag) [diag.submitted, diag.calls, diag.skipped, diag.prewarm, diag.expired, diag.idleInstances, diag.saves, diag.wipes]
      .forEach((v, i) => {
        const cells = countRows[i].cells;
        cells[1].textContent = v ? String(v.last) : '—';
        cells[2].textContent = v ? v.mean.toFixed(1) : '不可用';
        cells[3].textContent = v ? String(v.max) : '—';
      });
    const submit = run ? (run.submit.count ? run.submit.summary() : null) : report?.submit;
    [sample.samples ? sample.frame : null, sample.samples ? sample.update : null, sample.samples ? sample.draw : null, sample.gpu, submit, diag?.saveMs, diag?.drawMs, diag?.restoreMs, diag?.wipeMs].forEach((value, i) => {
      rows[i].hidden = !value;
      if (value) [value.mean, value.p95, value.max].forEach((n, j) => { rows[i].cells[j+1].textContent = n.toFixed(2); });
    });
  }
  field('pinReport').onclick = () => { baseline = benchmark.report; baselineInputs = currentInputs; render(); };
  field('clearReport').onclick = () => { baseline = undefined; baselineInputs = ''; render(); };
  field('diagnostics').onchange = () => { meter.diagnostics = field('diagnostics').checked; render(); };
  start.onclick = () => {
    try {
      if (context.scheduler.isPaused || context.viewport.isBabylonRenderingPaused || document.hidden) throw Error('请恢复场景后再开始压测。');
      const base = request();
      const inputs = JSON.stringify(base.inputs ?? {});
      benchmark.start(base, settings());
      currentInputs = inputs;
      error = '';
      stats.open = true;
    } catch (e) { error = e instanceof Error ? e.message : String(e); }
    render();
  };
  function finish(reason: string) { benchmark.finish(reason); render(); }
  stop.onclick = () => finish('手动停止');
  field('sampling').onchange = () => { benchmark.setSampling(field('sampling').checked); render(); };
  field('gpu').onchange = () => { meter.setGpu(field('gpu').checked); render(); };
  monitor.onchange = () => { benchmark.setMonitoring(monitor.checked); render(); };
  reset.onclick = () => { benchmark.reset(); error = ''; render(); };
  download.onclick = () => {
    if (!benchmark.report) return;
    const link = document.createElement('a');
    link.download = 'skill-effect-' + benchmark.report.presetId + '-' + Date.now() + '.json';
    const comparison = baseline && baseline !== benchmark.report
      ? { baseline, delta: compareReports(baseline, benchmark.report, baselineInputs === currentInputs) } : undefined;
    const data = JSON.stringify({ ...benchmark.report, comparison }, null, 2);
    link.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  form.oninput = estimate;
  stats.ontoggle = stress.ontoggle = render;
  const unregister = context.scheduler.register({ id: 'skill-effect-metrics', phase: 'debug', order: 355,
    intervalSeconds: .25, description: '特效压力测试统计', enabled: () => !content.hidden && ((stats.open && benchmark.sampling) || stress.open || !!benchmark.current), run: render });
  estimate();
  function sync() {
    if (content.hidden) benchmark.finish('面板折叠');
    benchmark.setMonitoring(!content.hidden && monitor.checked);
    if (!content.hidden) render();
  }
  return { sync, dispose() { unregister(); benchmark.finish('模块卸载'); benchmark.setMonitoring(false); } };
}
