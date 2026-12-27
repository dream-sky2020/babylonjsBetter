import { resolveAppAssetUrl } from '@/core/resources/appAssetUrl';
import type { SkillEffectService, SkillEffectState } from './skillEffect.service';
import { effectPath, effectSource, type EffectLog, type EffectRecord } from './skillEffect.debug';
import type { mountTimeline } from './skillEffect.timeline';

export function mountInspector(panel: HTMLElement, api: SkillEffectService, log: EffectLog,
  timeline: ReturnType<typeof mountTimeline>, names: Map<string, string>,
  copy: (record: EffectRecord, paused: boolean) => void) {
  const fields = new Map<string, HTMLInputElement>();
  function field(key: string) {
    let node = fields.get(key);
    if (!node) {
      node = panel.querySelector<HTMLInputElement>('[data-fx="' + key + '"]')!;
      fields.set(key, node);
    }
    return node;
  }
  const box = field('inspector');
  box.innerHTML = `
    <div class="fx-options"><label><input type="checkbox" data-fx="pin">锁定实例</label>
      <label><input type="checkbox" data-fx="record" checked>记录历史</label>
      <label><input type="checkbox" data-fx="batch">合并批次</label></div>
    <div class="fx-grid"><select data-fx="source" aria-label="按来源筛选"><option value="">全部来源</option>
      <option>面板调试</option><option>调试副本</option><option>地图交互</option><option>对话</option><option>其他调用</option>
    </select><input type="search" data-fx="filter" placeholder="ID、预设、分组或来源"></div>
    <div class="fx-grid"><button data-fx="running">运行中</button><button data-fx="past">历史记录</button></div>
    <div data-fx="instances"></div>
    <div data-fx="history" hidden></div>
    <button data-fx="clearHistory" hidden>清空历史</button>
    <details data-fx="info"><summary>实例详情</summary>
      <div data-fx="summary"></div><div data-fx="path"></div>
      <label hidden><input type="checkbox" data-fx="control">直接控制原实例（可能阻塞或取消交互）</label>
      <div class="fx-grid"><button data-fx="copy">复制为调试实例</button><button data-fx="repeat">重播为副本</button></div>
      <a data-fx="open" target="_blank" rel="noopener">打开特效编辑器 ↗</a>
      <details data-fx="parameters"><summary>实际输入与调用参数</summary><pre data-fx="json"></pre></details>
    </details>`;
  const list = field('instances'), history = field('history'), pin = field('pin'), control = field('control');
  const info = field('info') as unknown as HTMLDetailsElement;
  const params = field('parameters') as unknown as HTMLDetailsElement;
  const nodes = new Map<string, HTMLElement>();
  const pastNodes = new Map<string, HTMLButtonElement>();
  let selected = '', latest = '', past = false;
  const record = () => log.active.get(selected) ?? log.history.get(selected);
  const name = (row: EffectRecord) => names.get(row.request.presetId!) ?? row.request.presetId;
  const summary = (row: EffectRecord) => [row.id, name(row), effectSource(row.origin), row.origin.batch].filter(Boolean).join(' · ');
  function focus(id: string, manual = true) {
    selected = id;
    control.checked = false;
    const target = api.getInstance(id);
    const row = record();
    if (manual) {
      info.open = true;
      pin.checked = !!target && !!target.inspect().length;
    }
    if (row && target && target.inspect().length) timeline.watch(target, !row.origin.panel);
    else if (timeline.isExternal()) {
      const previous = timeline.last();
      if (previous && api.getInstance(previous.id)) timeline.watch(previous, true);
    }
    render();
  }
  function details() {
    const row = record();
    info.hidden = !row;
    if (!row) {
      field('json').textContent = '';
      field('path').textContent = '';
      return;
    }
    info.querySelector('summary')!.textContent = '详情 · ' + summary(row);
    if (!info.open) return;
    const state = row.state ?? api.getInstance(selected)?.inspect();
    if (!state) return;
    const status = { loading: '加载中', playing: '播放中', paused: '暂停', completed: '完成', cancelled: '取消', failed: '失败' };
    const req = row.request;
    const error = row.result?.status === 'failed' ? row.result.error : '';
    field('summary').textContent = [
      new Date(row.createdAt).toLocaleTimeString() + ' · ' + status[state.status] + ' · ' + state.frame + '/' + state.length + ' 帧 · ' + state.speed + '×',
      '分组 ' + (req.group || '无') + ' · 种子 ' + (req.seed ?? '—'),
      '位置 (' + state.x.toFixed(1) + ', ' + state.y.toFixed(1) + ') · ' + Math.round(req.scale! * 100) + '% · ' + req.rotation + '°' + (req.mirror ? ' · 镜像' : ''),
      row.origin.waitForCompletion ? '调用方等待播放结束' : '', error,
    ].filter(Boolean).join('\n');
    field('path').textContent = effectPath(row.origin) || row.origin.caller || effectSource(row.origin);
    control.parentElement!.hidden = !!row.state || !!row.origin.panel;
    const available = log.canCopy(row.id);
    field('copy').disabled = field('repeat').disabled = !available;
    field('copy').title = available ? '在当前帧建立暂停的独立副本' : '正在加载、加载失败或重播计划已过期';
    const open = box.querySelector<HTMLAnchorElement>('a')!;
    open.hidden = !import.meta.env.DEV;
    if (!open.hidden) open.href = resolveAppAssetUrl('labs/standalone/skill-effect-editor-lab/index.html') + '?presetId=' + encodeURIComponent(state.presetId);
    if (params.open) {
      const json = field('json');
      if (json.dataset.id !== row.id || json.dataset.status !== state.status) {
        json.dataset.id = row.id;
        json.dataset.status = state.status;
        json.textContent = JSON.stringify({ inputs: row.inputs, request: req, origin: row.origin }, null, 2);
      }
    }
  }
  function matches(row: EffectRecord) {
    const source = field('source').value, term = field('filter').value.trim().toLowerCase();
    return (!source || source === effectSource(row.origin)) && (!term ||
      [summary(row), row.request.presetId, row.request.group, effectPath(row.origin), row.origin.caller].join(' ').toLowerCase().includes(term));
  }
  function makeNode(row: EffectRecord) {
    const node = document.createElement('div');
    node.className = 'fx-instance';
    node.dataset.instance = row.id;
    node.innerHTML = '<span role="button" tabindex="0"></span><button></button><button>停止</button>';
    const [pause, remove] = node.querySelectorAll('button');
    const label = node.querySelector('span')!;
    label.onclick = () => focus(row.id);
    label.onkeydown = e => { if (e.key === 'Enter') focus(row.id); };
    pause.onclick = () => {
      const instance = api.getInstance(row.id);
      if (instance?.inspect().status === 'paused') instance.resume(); else instance?.pause();
    };
    remove.onclick = () => api.stop(row.id);
    node.title = row.id + ' · ' + row.request.group;
    list.append(node);
    nodes.set(row.id, node);
    return node;
  }
  function render(rows: readonly SkillEffectState[] = api.inspect().instances) {
    if (panel.hidden) return;
    const newest = rows.at(-1);
    const lostPin = pin.checked && !!selected && !log.active.has(selected);
    if (selected && !log.active.has(selected)) {
      pin.checked = false;
      control.checked = false;
    }
    if (newest && newest.id !== latest && newest.length && !past) {
      latest = newest.id;
      if (!pin.checked && !log.active.get(latest)?.origin.panel) {
        selected = latest;
        control.checked = false;
        timeline.watch(api.getInstance(latest)!, true);
      }
    }
    field('running').textContent = '运行中 ' + rows.length;
    field('past').textContent = '历史记录 ' + log.history.size;
    for (const [id, node] of nodes) if (!log.active.has(id)) { node.remove(); nodes.delete(id); }
    if (!past && lostPin && newest?.length) {
      const row = log.active.get(newest.id);
      if (row?.origin.panel) {
        selected = newest.id;
        timeline.watch(api.getInstance(newest.id)!, false);
      }
    }
    const batches = new Map<string, number>();
    if (field('batch').checked) for (const row of log.active.values()) {
      if (row.origin.batch) batches.set(row.origin.batch, (batches.get(row.origin.batch) ?? 0) + 1);
    }
    for (const state of rows) {
      const row = log.active.get(state.id);
      if (!row) continue;
      const node = nodes.get(row.id) ?? makeNode(row);
      const batch = row.origin.batch, count = batch && batches.get(batch);
      node.hidden = !matches(row) || count === 0;
      if (node.hidden) continue;
      if (count && batch) batches.set(batch, 0);
      node.dataset.selected = String(selected === row.id);
      const text = summary(row) + (count ? ' ×' + count : '') + ' · ' +
        (state.status === 'loading' ? '加载中' : state.frame + '/' + state.length);
      if (node.firstElementChild!.textContent !== text) node.firstElementChild!.textContent = text;
      const buttons = node.querySelectorAll('button');
      const caption = state.status === 'paused' ? '继续' : '暂停';
      if (buttons[0].textContent !== caption) buttons[0].textContent = caption;
      buttons[0].disabled = buttons[1].disabled = !row.origin.panel && !(selected === row.id && control.checked);
    }
    for (const [id, node] of pastNodes) if (!log.history.has(id)) { node.remove(); pastNodes.delete(id); }
    if (past) for (const row of log.history.values()) {
      let node = pastNodes.get(row.id);
      if (!node) {
        node = document.createElement('button');
        node.dataset.record = row.id;
        node.textContent = new Date(row.endedAt!).toLocaleTimeString() + ' · ' + ({ completed: '完成', cancelled: '取消', failed: '失败' })[row.result!.status] + ' · ' + summary(row);
        node.onclick = () => focus(row.id);
        history.prepend(node);
        pastNodes.set(row.id, node);
      }
      node.hidden = !matches(row);
      node.dataset.selected = String(selected === row.id);
    }
    details();
  }
  function tab(value: boolean) {
    past = value;
    list.hidden = value;
    history.hidden = field('clearHistory').hidden = !value;
    field('running').setAttribute('aria-pressed', String(!past));
    field('past').setAttribute('aria-pressed', String(past));
    render();
  }
  control.onchange = () => {
    const target = api.getInstance(selected);
    if (target) timeline.watch(target, true, control.checked);
    render();
  };
  pin.onchange = () => {
    const next = api.inspect().instances.at(-1);
    if (!pin.checked && next?.length) focus(next.id, false);
    if (!selected) pin.checked = false;
  };
  field('record').onchange = () => { log.recording = field('record').checked; };
  field('batch').onchange = field('source').onchange = field('filter').oninput = () => render();
  field('past').onclick = () => tab(true);
  field('running').onclick = () => tab(false);
  field('clearHistory').onclick = () => { log.clear(); render(); };
  info.ontoggle = params.ontoggle = details;
  for (const key of ['copy', 'repeat']) field(key).onclick = () => {
    const row = record();
    if (row) copy(row, key === 'copy');
  };
  tab(false);
  return {
    render,
    locked: () => pin.checked && log.active.has(selected),
    release() { pin.checked = false; selected = ''; control.checked = false; },
    follow(id: string) {
      selected = latest = id;
      control.checked = false;
      tab(false);
    },
  };
}
